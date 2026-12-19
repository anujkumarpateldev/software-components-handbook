#!/bin/bash
# Count io-wq worker threads (iou-wrk-*) while fio runs, buffered I/O, io_uring qd32
F=/var/tmp/aio/data
count() { sleep 2; ps -eLo comm | grep -c '^iou-wrk' ; }
echo "== buffered randread, cache dropped"
sync; echo 3 | sudo tee /proc/sys/vm/drop_caches >/dev/null
fio --name=r --filename=$F --rw=randread --bs=4k --ioengine=io_uring --iodepth=32 --direct=0 --runtime=5 --time_based --cpus_allowed=0 --output-format=terse >/dev/null &
echo "iou-wrk threads: $(count)"; wait
echo "== buffered randwrite, fsync=1"
fio --name=w --filename=$F --rw=randwrite --bs=4k --ioengine=io_uring --iodepth=32 --direct=0 --fsync=1 --runtime=5 --time_based --cpus_allowed=0 --size=256m --output-format=terse >/dev/null &
echo "iou-wrk threads: $(count)"; wait
