#!/bin/bash
# usage: cpu.sh <wrk args...>  - runs wrk (on CPUs 2,3) and prints nginx worker CPU% during the run
W=$(pgrep -f "nginx: worker" | head -1)
T0=$(awk '{print $14+$15}' /proc/$W/stat)
S0=$(date +%s.%N)
taskset -c 2,3 wrk "$@" | grep -E "Requests/sec|errors"
T1=$(awk '{print $14+$15}' /proc/$W/stat)
S1=$(date +%s.%N)
HZ=$(getconf CLK_TCK)
python3 -c "print('nginx worker CPU: %.0f%%' % (100*($T1-$T0)/$HZ/($S1-$S0)))"
