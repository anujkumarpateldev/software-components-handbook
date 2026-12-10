# Experiments: what does an API gateway cost?

Used in the API Gateway topic. Measured on 2026-12-10 on one 4-vCPU cloud VM (Intel Xeon @ 2.10 GHz),
Ubuntu, OpenJDK 21.0.13, everything over loopback.

## 1. Gateway overhead per request (`bench.sh`)

- **Backend:** Nginx returning a 28-byte JSON body (`backend.conf`), pinned to CPU 3. It is deliberately
  trivial, so what we see is the gateway's own cost.
- **Gateways**, both pinned to CPUs 0 and 1:
  - Nginx 1.24, 2 workers (`nginx-gateway.conf`).
  - Spring Cloud Gateway 5.1.0 on Spring Boot 4.2.0 (WebFlux, Reactor Netty), `-Xmx512m` (`scg/`).
- **Load:** `wrk -t1 -c50 -d15s --latency` on CPU 2. Spring Cloud Gateway was warmed up for 50 s first.
- **Redis:** Redis 7.0.15 on CPU 3, used by Spring Cloud Gateway's `RedisRateLimiter` (a Lua token bucket).
  The rate limits are set so high that nothing is rejected: we measure the cost of checking.

| Path | Requests/s | Avg latency | p99 latency |
|---|---|---|---|
| Backend directly (no gateway) | 155,436 | 0.24 ms | 0.93 ms |
| Nginx: proxy only | 115,543 | 0.44 ms | 1.39 ms |
| Nginx: + local rate limit (`limit_req`) | 114,098 | 0.44 ms | 1.39 ms |
| Nginx: + external auth call (`auth_request` to a second service) | 70,979 | 0.72 ms | 2.04 ms |
| Spring Cloud Gateway: proxy only | 18,412 (repeats: 17,135 / 17,775) | 2.95 ms | 10.51 ms |
| SCG: + JWT RS256 verification | 11,777 | 4.45 ms | 13.97 ms |
| SCG: + JWT ES256 verification | 2,115 | 23.71 ms | 49.22 ms |
| SCG: + Redis rate limiter | 10,100 | 5.25 ms | 21.34 ms |

**CPU per request:**
- Nginx proxying used 190% CPU at 119,411 req/s, about **16 µs per request**. The backend used 79% of a core.
- Spring Cloud Gateway used 197% CPU at 17,135–17,775 req/s, about **113 µs per request**.

Both gateways were CPU-bound on their two cores.

## 2. JWT signature verification cost (`JwtVerifyBench.java`)

The signature check is the dominant cost of validating a JWT locally. This was measured with JDK 21
crypto on one core (`taskset -c 0 java JwtVerifyBench.java`), best of 5 one-second rounds after a 3 s warm-up:

| Operation | µs per op | Per second per core |
|---|---|---|
| HS256 (HMAC-SHA256) verify | 0.9 | 1,175,143 |
| RS256 (RSA-2048) verify | 40.8 | 24,483 |
| ES256 (ECDSA P-256) verify | 770.2 | 1,298 |
| EdDSA (Ed25519) verify | 725.1 | 1,379 |
| RS256 sign (issuer side, for comparison) | 1,098.5 | 910 |

OpenSSL 3.0.13 on the same core (`openssl speed -seconds 3 ecdsap256 rsa2048 ed25519`) gave:

| Operation | OpenSSL verify/s | OpenSSL sign/s |
|---|---|---|
| RSA-2048 | 43,541 (23 µs) | 2,485 (402 µs) |
| ECDSA P-256 | 12,032 (83 µs) | 35,147 |
| Ed25519 | 7,909 (126 µs) | 22,566 |

In this JDK, ECDSA and EdDSA verification are about 6 to 9 times slower than in OpenSSL. RSA
verification is cheap everywhere, because the public exponent is small.

## 3. Rate-limiting algorithms (`rate_limit_sim.py`)

The limit is 100 requests/s per client. An adversarial client sends 100 requests just before a
window boundary, 100 just after it, and then 1,000 req/s for 3 seconds. "Worst 1-second span" is
the most requests the backend received in any sliding second.

| Algorithm | Accepted | Worst 1-second span |
|---|---|---|
| Fixed window (per-second counter) | 450 | 200 |
| Sliding window counter (weighted) | 405 | 195 |
| Sliding log (exact) | 398 | 100 |
| Token bucket, burst 100 | 409 | 199 |
| Token bucket, burst 20 | 329 | 119 |

The last test used local limiters, one per gateway instance, each a token bucket with burst 100. The
client sent 1,000 req/s round robin across the instances. Accepted in steady state:

- 1 instance: 100 req/s
- 2 instances: 200 req/s
- 4 instances: 400 req/s
- 8 instances: 1,000 req/s (everything the client sent)

## Run it

```bash
sudo apt-get install -y nginx redis-server wrk openjdk-21-jdk maven
mkdir -p /tmp/gw/body /tmp/gw/proxy
taskset -c 3 redis-server --daemonize yes --save '' --appendonly no
nginx -c "$PWD/backend.conf"
nginx -c "$PWD/nginx-gateway.conf"
(cd scg && mvn -q -DskipTests package)
taskset -c 0,1 java -Xms512m -Xmx512m -jar scg/target/gateway-bench-1.0.jar &
sleep 15
curl -s localhost:8200/token/rs > /tmp/gw/rs.tok
curl -s localhost:8200/token/es > /tmp/gw/es.tok
./bench.sh

taskset -c 0 java JwtVerifyBench.java
python3 rate_limit_sim.py
```
