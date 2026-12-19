#!/bin/sh
# epoll (../event-loop/echo_epoll) vs io_uring (uring_echo) echo servers on one core, same load generator,
# 64-byte ping-pong, 5 runs of 8 s each; prints every run (take the median).
LG=../event-loop/loadgen
ulimit -n 20000
for conns in 50 500; do
  for s in epoll uring; do
    for r in 1 2 3 4 5; do
      port=$((9400 + r))
      if [ $s = epoll ]; then taskset -c 0 ../event-loop/echo_epoll $port & else taskset -c 0 ./uring_echo $port & fi
      sleep 0.5
      echo "$s conns=$conns run $r: $(taskset -c 2,3 $LG -p $port -c $conns -d 8)"
      kill $!; wait $! 2>/dev/null; sleep 0.5
    done
  done
done
