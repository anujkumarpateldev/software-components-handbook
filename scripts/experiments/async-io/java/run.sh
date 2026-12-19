#!/bin/sh
# Netty 4.2 echo server on nio, epoll and io_uring transports, one event loop thread, JVM pinned to CPU 0.
# 5 s warm-up, then 3 measured runs of 8 s with 50 and 500 clients. Run from the async-io directory.
ulimit -n 20000
for t in nio epoll io_uring; do
  taskset -c 0 java -jar java/target/netty-transports-1.0.jar $t 9500 > /dev/null 2>&1 &
  pid=$!; sleep 2
  taskset -c 2,3 ../event-loop/loadgen -p 9500 -c 50 -d 5 > /dev/null
  for c in 50 500; do for r in 1 2 3; do echo "netty $t conns=$c run $r: $(taskset -c 2,3 ../event-loop/loadgen -p 9500 -c $c -d 8)"; done; done
  kill $pid; wait $pid 2>/dev/null; sleep 1
done
