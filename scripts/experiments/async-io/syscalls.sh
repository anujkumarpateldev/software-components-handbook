#!/bin/sh
# System calls per request, epoll vs io_uring echo server (50 clients, 64 B), counted with bpftrace
# over 4 s in the middle of an 8 s load. Needs tracefs: sudo mount -t tracefs nodev /sys/kernel/tracing
ulimit -n 20000
for s in echo_epoll uring_echo; do
  if [ $s = echo_epoll ]; then taskset -c 0 ../event-loop/echo_epoll 9300 & else taskset -c 0 ./uring_echo 9300 & fi
  pid=$!; sleep 0.5
  taskset -c 2,3 ../event-loop/loadgen -p 9300 -c 50 -d 8 > /tmp/lg.txt &
  sleep 3
  # syscall numbers (x86_64): 0 read, 1 write, 232 epoll_wait, 426 io_uring_enter
  sudo bpftrace -q -e "tracepoint:raw_syscalls:sys_enter /pid == $pid/ { @calls[args->id] = count(); @total = count(); } interval:s:4 { exit(); }" > /tmp/bt.txt 2>&1
  wait %2; kill $pid; wait $pid 2>/dev/null
  rps=$(awk '{print $2}' /tmp/lg.txt)
  echo "$s: $(cat /tmp/lg.txt)"
  grep -E "@" /tmp/bt.txt | sed 's/^/    /'
  total=$(grep "@total" /tmp/bt.txt | awk '{print $2}')
  python3 -c "print('    syscalls per request: %.3f' % ($total / ($rps * 4)))"
done
