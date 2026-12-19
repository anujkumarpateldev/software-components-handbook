# Threads, processes and concurrency models: measured numbers behind the topic

Everything here runs on Linux. Numbers in the topic come from `results.txt` (output of `run.sh`), `starve-results.txt`, `gil-results.txt`, `structured-results.txt` and the captures in `trace/`.

## Setup

- Linux 6.18.44 VM, Intel Xeon @ 2.30 GHz, 4 vCPUs, 16 GB. Default limits: `pid_max` 32,768, `threads-max` 128,516, `max_map_count` 65,530.
- gcc, Go 1.24, OpenJDK 21.0.13 and 25.0.5 (Ubuntu packages), Python 3.13 (default GIL build).
- Java platform-thread numbers varied by about ±30% between runs; the rest by under 10%.

## Files

| File | What it is |
|---|---|
| `spawn.c` | Cost of fork, vfork, posix_spawn of `/bin/true` and pthread_create, with a 2 MB and a 1 GB parent |
| `ctxswitch.c` | Context-switch cost: two threads or two processes ping-pong over pipes, same CPU and two CPUs |
| `threadmem.c` | Memory per idle thread (RSS, kernel stack, page tables, slab) and the thread limit |
| `clones.c` | One fork, one thread, one vfork, for `strace -f` (`trace/clones-strace.txt`) |
| `prefork.c` | The "Build it yourself" prefork echo server |
| `pool.c` | Thread pool with a bounded queue; 10,000 tasks that each wait 100 ms |
| `starve.py` | How many of N connections an echo server answers within 2 s (`starve-results.txt`) |
| `go/main.go` | Goroutine creation, memory per blocked goroutine, channel ping-pong |
| `java/Threads.java` | Platform vs virtual threads: start cost, memory, hand-off, Little's law, pinning (`synchronized` vs `ReentrantLock`) |
| `java/Structured.java` | Structured concurrency and scoped values on JDK 25 (`--enable-preview`) |
| `gil.py` | CPU-bound work on threads vs processes under the GIL |
| `trace/` | strace of clone flags, JDK 21 `tracePinnedThreads` output, JFR pinned-event counts |

## Run

```sh
./run.sh                                   # C, Go and Java on JDK 21 and 25; writes nothing, prints results
./prefork 9500 4 & ../event-loop/echo_threads 9501 & ../event-loop/echo_epoll 9502 &
for p in 9500 9501 9502; do python3 starve.py $p 50; done
./pool 200 && ./pool 2000 && ./pool 10000
java --enable-preview --source 25 java/Structured.java
python3 gil.py
```

`threadmem 40000 64` deliberately runs into the thread limit; raise `kernel.pid_max` to go further.
