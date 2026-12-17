# Event loop: measured numbers behind the topic

Everything here runs on Linux. Numbers in the topic come from `results.txt`, `java-results.txt` and the traces in `strace/`.

## Setup

- Linux 6.18 VM, Intel Xeon @ 2.10 GHz, 4 vCPUs, 16 GB. Servers pinned to CPU 0 (CPUs 0-1 for the two-loop test), load generator to CPUs 2-3.
- Loopback TCP, `TCP_NODELAY`, 64-byte ping-pong messages unless noted. Run-to-run variation was about ±10%.
- Redis 7.0.15, Nginx 1.24.0, Node.js 22 (libuv 1.51.0), Python 3.13, Go 1.24, OpenJDK 21.0.13.

## Files

| File | What it is |
|---|---|
| `echo_epoll.c` | The "Build it yourself" loop: non-blocking, partial writes, backpressure, `-e` edge-triggered, `-w N` loops with `SO_REUSEPORT`, `-s ms` blocking work per message |
| `echo_threads.c` | Thread per connection, blocking I/O |
| `echo_selectpoll.c` | The same loop on `select` or `poll` |
| `loadgen.c` | Ping-pong load generator with idle connections and latency percentiles |
| `waitcost.c` | Cost of one wait call with N fds, one ready |
| `herd.c` | Thundering herd: shared listener, `EPOLLEXCLUSIVE`, `SO_REUSEPORT` |
| `java/EchoServers.java` | NIO selector, platform threads, virtual threads |
| `servers/` | The Node.js, asyncio, Go and Nginx servers we traced |
| `strace/` | Raw `strace` output for Redis, Nginx, Node.js, asyncio, Go, Java NIO and virtual threads |

## Run

```sh
python3 bench.py                         # builds the C programs; models idle memory slow loops
taskset -c 1 ./waitcost 10 100 1000 10000
for m in shared exclusive reuseport; do ./herd $m; done

cd java && javac -d out EchoServers.java && cd ..
taskset -c 0 java -cp java/out EchoServers nio 9700 &
taskset -c 2,3 ./loadgen -p 9700 -c 50 -d 8
```

The memory tests open 10,000 connections on each side: raise `ulimit -n` to 20,000 first.
