# Redis: measured numbers behind the topic

Numbers behind the Redis topic's CostBars, the timeline figure and the deep dives.

## Setup

- Redis 7.0.15 (Ubuntu package), started fresh for every test on port 6400 with persistence off
  unless the test is about persistence. `--enable-debug-command yes` is set so `DEBUG POPULATE` works.
- Intel Xeon @ 2.10 GHz, 4 vCPUs. `redis-server` is pinned to CPU 0, `redis-benchmark` and the Java client to CPUs 2-3.
- Java: 21.0.13, Jedis 8.0.2 and Lettuce 7.8.0.RELEASE (the versions Spring Boot 4.2.0 manages).

## Run

```sh
python3 bench.py                      # all tests: throughput iothreads memory slow persistence
python3 bench.py slow                 # one test

# Java clients (start a server on 6400 first, for example: taskset -c 0 redis-server --port 6400 --save '')
cd java && mvn -q package -DskipTests
taskset -c 2,3 java -jar target/redis-java-bench-1.0.jar 6400
```

## Results (`results.txt`, `java-results.txt`)

| Test | Result |
|---|---|
| SET / GET, 50 clients, no pipelining | 150,841 / 159,949 per second, Redis at 96% of one core |
| SET / GET, 50 clients, pipeline 16 | 614,817 / 666,222 per second |
| GET, 1 client | 26,918 per second (round trip bound, 47% CPU) |
| GET with io-threads 1 vs 2 | 170,111 vs 205,086 per second (192% CPU) |
| 1M string keys, 50-byte values | 136.4 bytes per key (130 MB) |
| 1M fields in 10,000 listpack hashes | 62.2 bytes per field (59 MB) |
| `KEYS *` over 1M keys | 332 ms on the server; a PING sent meanwhile waited 317 ms |
| `SCAN` the same keys, COUNT 1000 | 5.2 ms per batch at most |
| `DEL` vs `UNLINK` of a 2M-field hash | 401.6 ms vs 6.1 ms |
| `BGSAVE` of 5M keys (904 MB) | fork 11.6 ms, RDB 179 MB, 10 s, 65 MB copy-on-write |
| SET throughput with AOF off / everysec / always | 153,799 / 124,906 / 74,944 per second |

| Java client case | GET/s |
|---|---|
| Jedis, 1 thread | 29,384 |
| Jedis pool, default max 8, 64 threads | 107,006 |
| Jedis pool, max 64, 64 threads | 125,128 |
| Jedis, 1 thread, pipeline of 100 | 980,720 |
| Lettuce sync, 1 thread | 15,426 |
| Lettuce sync, 64 threads on one connection | 113,064 |
| Lettuce async, 100 in flight | 183,388 |

Notes:

- The first PING sample before `KEYS` ran was 7.9 ms in the recorded run (start-up noise; an earlier run gave 0.57 ms).
- During `BGSAVE` the fork child shares CPU 0 with the server because of `taskset`, so SET throughput
  during the save (79,821 per second) is lower than it would be with a spare core.
- Numbers are from one VM and one run each; treat them as orders of magnitude, not as a spec.
