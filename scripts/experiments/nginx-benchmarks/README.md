# Experiment: how many requests can one Nginx worker handle?

Used in the Nginx topic ("How many requests can Nginx handle?" and the deep dive).

## Setup (measured 2026-12-09)

- One 4-vCPU cloud VM (Intel Xeon @ 2.10 GHz), Ubuntu, everything on the same machine over loopback.
- Nginx 1.24.0 (Ubuntu package), `worker_processes 1` pinned to CPU 0 (`worker_cpu_affinity 0001`),
  `access_log off`, `sendfile on`, keep-alive for 300 s.
- Load generator: [wrk](https://github.com/wg/wrk), pinned to CPUs 2 and 3 with `taskset`,
  `-t2 -c100 -d10s` unless stated.
- Backends: three embedded Tomcat 11.0.29 instances on OpenJDK 21 (the `SlowClientServer` from
  `../tomcat-slow-clients`, `maxThreads=50`) on ports 8081–8083, pinned to CPUs 1 and 2. `/fast` returns
  a 2-byte body.
- TLS tests use TLS 1.3 only, with session cache and session tickets **off**, so every new connection
  is a full handshake. Certificates: ECDSA P-256 and RSA-2048 (self-signed).

Loopback numbers are best-case: no real network, no packet loss, tiny responses, and the client shares
the machine. They show the shape of the costs (what is cheap and what is expensive), not a number to
promise in production.

## Results

| Test | Requests/s | Notes |
|---|---|---|
| Static 1 KB file, keep-alive, 1 worker | 92,805 (repeat runs 83,564 / 95,788 / 97,391) | worker at 99% CPU; avg latency 1.08 ms |
| Static 1 KB file, keep-alive, **2 workers** | 200,632 / 202,071 / 205,134 | `nginx-2-workers.conf` (port 8200), CPUs 0 and 1 |
| Static 100 KB file, keep-alive | 51,415 | 4.92 GB/s through `sendfile()` |
| HTTPS 1 KB, keep-alive, ECDSA | 68,827 | encryption only, no handshakes |
| Plain HTTP, new connection per request | 51,742 | `-H "Connection: close"` |
| HTTPS, new TLS 1.3 connection per request, ECDSA P-256 | 3,348 / 3,092 | worker at 93% CPU |
| HTTPS, new TLS 1.3 connection per request, RSA-2048 | 1,609 / 1,413 | worker at 99% CPU |
| One Tomcat directly (`/fast`) | 51,530 | wrk on CPU 3 only |
| Nginx → 3 Tomcats, upstream keep-alive pool | 30,008 | one Nginx core is the bottleneck (two connections per request) |
| Nginx `proxy_cache` HIT | 69,033 | avg latency 0.73 ms; Tomcats not touched |

**Idle connections:** 10,000 idle keep-alive connections raised the worker's RSS from 11,820 KB to
17,188 KB, about **0.54 KB per idle connection** (Nginx frees the request buffers of idle keep-alive
connections; the kernel socket buffers are not counted in RSS).

**Nginx vs Apache prefork, 1,000 idle keep-alive connections** (`idle_pss.py`, PSS summed over all
server processes, so shared pages are split fairly):

| Server | Processes | Memory (PSS) before → after | Per idle connection |
|---|---|---|---|
| Nginx 1.24, 1 worker (`nginx-2-workers.conf` with `worker_processes 1`) | 2 → 2 | 9,552 KB → 10,398 KB | **0.8 KB** |
| Apache httpd 2.4.58, prefork MPM, only 2 modules loaded (`apache-prefork.conf`) | 53 → 1,076 | 22,783 KB → 182,217 KB | **159 KB** |

Apache prefork needs one process per connection, so 1,000 idle connections created about 1,000 new
processes. This minimal Apache has almost no modules; real prefork servers with `mod_php` or many
modules use several MB per process.

## Run it

```bash
sudo apt-get install -y nginx wrk
mkdir -p /tmp/ngx/www /tmp/ngx/body /tmp/ngx/proxy /tmp/ngx/cache
head -c 1024 /dev/urandom | base64 -w0 | head -c 1024 > /tmp/ngx/www/1k.html
head -c 102400 /dev/urandom > /tmp/ngx/www/100k.bin
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 30 \
  -subj /CN=localhost -keyout /tmp/ngx/ec.key -out /tmp/ngx/ec.crt
openssl req -x509 -newkey rsa:2048 -nodes -days 30 \
  -subj /CN=localhost -keyout /tmp/ngx/rsa.key -out /tmp/ngx/rsa.crt
cp nginx.conf cpu.sh idle.py /tmp/ngx/

# three Tomcats (build SlowClientServer as described in ../tomcat-slow-clients/README.md)
for p in 8081 8082 8083; do taskset -c 1,2 java -cp 'out:lib/*' SlowClientServer $p 50 false & done

nginx -c /tmp/ngx/nginx.conf
cd /tmp/ngx
./cpu.sh -t2 -c100 -d10s http://127.0.0.1:8100/1k.html            # static
./cpu.sh -t2 -c100 -d10s http://127.0.0.1:8100/100k.bin           # static, large
./cpu.sh -t2 -c100 -d10s https://127.0.0.1:8443/1k.html           # TLS keep-alive
./cpu.sh -t2 -c100 -d10s -H "Connection: close" http://127.0.0.1:8100/1k.html
./cpu.sh -t2 -c100 -d10s -H "Connection: close" https://127.0.0.1:8443/1k.html  # ECDSA handshakes
./cpu.sh -t2 -c100 -d10s -H "Connection: close" https://127.0.0.1:8444/1k.html  # RSA handshakes
taskset -c 3 wrk -t1 -c100 -d10s http://127.0.0.1:8081/fast      # Tomcat directly
./cpu.sh -t2 -c100 -d10s http://127.0.0.1:8101/fast               # Nginx -> 3 Tomcats
./cpu.sh -t2 -c100 -d10s http://127.0.0.1:8102/fast               # proxy_cache HIT
python3 idle.py 8100 10000                                        # memory per idle connection
                                                                  # (needs ulimit -n > 10000)

# Nginx vs Apache prefork, 1,000 idle connections
sudo apt-get install -y apache2
apache2 -f "$PWD/apache-prefork.conf" -k start
python3 idle_pss.py 8300 1000 'apache2 -f'
python3 idle_pss.py 8100 1000 'nginx: (master|worker)'
```
