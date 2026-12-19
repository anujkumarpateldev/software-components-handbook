#!/bin/sh
# Runs every experiment in this directory and prints the results (results.txt is this output).
# Needs gcc, Go 1.22+, and JDK 21 and JDK 25 (paths below; override with J21= J25=).
J21=${J21:-/usr/lib/jvm/java-21-openjdk-amd64/bin/java}
J25=${J25:-/usr/lib/jvm/java-25-openjdk-amd64/bin/java}
echo "# $(uname -sr), $(nproc) vCPUs, $(grep -m1 'model name' /proc/cpuinfo | cut -d: -f2), $(date -u +%F)"
gcc -O2 -o spawn spawn.c -lpthread && gcc -O2 -o ctxswitch ctxswitch.c -lpthread && gcc -O2 -o threadmem threadmem.c -lpthread
echo "== spawn (pinned to CPU 1)"; taskset -c 1 ./spawn
echo "== context switch"; ./ctxswitch
echo "== memory per idle pthread"; ./threadmem 10000; sleep 2; ./threadmem 10000 64; sleep 2
echo "== thread limit (64 KB stacks)"; ./threadmem 40000 64 2>&1 | head -2
for f in kernel/threads-max kernel/pid_max vm/max_map_count; do echo "  $f = $(cat /proc/sys/$f)"; done
echo "== goroutines (GOMAXPROCS=1, CPU 1)"; (cd go && go build -o gor . && taskset -c 1 ./gor)
for J in $J21 $J25; do
  echo "== Java: $($J -version 2>&1 | grep -m1 version)"
  for m in start pingpong little pin pin-lock; do taskset -c 0-3 $J -Djdk.virtualThreadScheduler.parallelism=4 java/Threads.java $m 2>&1 | grep -v "Picked up\|^JDK"; done
  taskset -c 0-3 $J java/Threads.java mem-platform 10000 2>&1 | grep -v "Picked up\|^JDK"
  taskset -c 0-3 $J -Xmx4g java/Threads.java mem-virtual 1000000 2>&1 | grep -v "Picked up\|^JDK"
done
