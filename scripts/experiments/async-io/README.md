# Async I/O and io_uring: measured numbers behind the topic

Everything here runs on Linux. Numbers in the topic come from the `*-results.txt` files, `probe-output.txt` and the captures in `trace/`.

## Setup

- Linux 6.18.44 VM, Intel Xeon @ 2.30 GHz, 4 vCPUs (Enhanced IBRS, not affected by Meltdown, so no page-table-isolation cost on system calls). `kernel.io_uring_disabled = 0`.
- liburing 2.16 (built from [axboe/liburing](https://github.com/axboe/liburing); any version 2.5 or later works), fio 3.36, bpftrace, OpenJDK 21, Maven, Netty 4.2.22.Final.
- Servers pinned to CPU 0, load generator (`../event-loop/loadgen`) to CPUs 2-3. Loopback TCP, 64-byte ping-pong messages. Run-to-run variation on this VM was up to ±25%, so every network number is a median of several runs.
- bpftrace needs tracefs: `sudo mount -t tracefs nodev /sys/kernel/tracing`.

## Files

| File | What it is |
|---|---|
| `probe.c`, `opnames.h` | Which io_uring features and opcodes this kernel supports (`probe-output.txt`) |
| `rawring.c` | io_uring with raw system calls and `mmap`, no liburing: reads a file through the rings at queue depth 8 (`trace/rawring-strace.txt`) |
| `batch.c` | Cached 4 KB random reads: `pread` vs io_uring at batch 1 and 32, registered files and buffers, SQPOLL, NOPs |
| `disk.sh` | fio O_DIRECT and buffered random reads: psync, libaio, io_uring, registered, SQPOLL (`disk-results.txt`) |
| `workers.sh` | Counts `iou-wrk` threads during buffered reads and buffered writes with fsync (`workers-results.txt`) |
| `uring_echo.c` | The "Build it yourself" server: `SINGLE_ISSUER`, `DEFER_TASKRUN`, multishot accept, multishot recv with a provided buffer ring, one send in flight per connection |
| `net.sh` | epoll (`../event-loop/echo_epoll`) vs `uring_echo`, 50 and 500 clients, 5 runs each (`net-results.txt`) |
| `syscalls.sh` | System calls per request for both servers with bpftrace (`syscalls-results.txt`) |
| `java/` | Netty 4.2 echo server on nio, epoll and io_uring transports (`java-results.txt`) |
| `trace/` | `/proc/PID/fdinfo` of a running ring and io_uring tracepoint counts |

## Run

```sh
gcc -O2 -o probe probe.c -luring && ./probe
gcc -O2 -o rawring rawring.c && ./rawring /etc/services
head -c 100M /dev/urandom > /tmp/f100m && gcc -O2 -o batch batch.c -luring && ./batch /tmp/f100m 1000000
gcc -O2 -o uring_echo uring_echo.c -luring
(cd ../event-loop && gcc -O2 -o echo_epoll echo_epoll.c && gcc -O2 -o loadgen loadgen.c -lpthread)
sh net.sh
sudo sh syscalls.sh
sudo sh disk.sh            # writes a 4 GB file in /var/tmp/aio and drops the page cache
sudo sh workers.sh
(cd java && mvn -q package) && sh java/run.sh
```

If `io_uring_setup` fails with `EPERM`, io_uring is blocked by `kernel.io_uring_disabled` or by a seccomp profile (Docker's default blocks it).
