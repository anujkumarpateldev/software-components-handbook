#!/bin/sh
# Random 4 KB O_DIRECT reads from a 4 GB file on the VM's virtio disk, 15 s per engine.
# Same work, different ways to wait for the disk: blocking threads, libaio, io_uring.
F=${1:-/var/tmp/aio/data}
COMMON="--filename=$F --size=4G --rw=randread --bs=4k --direct=1 --time_based --runtime=15 --group_reporting --cpus_allowed=0-1"
run() { name=$1; shift
  fio --name=$name $COMMON "$@" --output-format=json > /tmp/fio-$name.json 2>/dev/null
  python3 - "$name" /tmp/fio-$name.json <<'PY'
import json, sys
j = json.load(open(sys.argv[2])); r = j['jobs'][0]; rd = r['read']
p = rd['clat_ns']['percentile']
print(f"{sys.argv[1]:26s} IOPS {rd['iops']:9.0f}  avg {rd['clat_ns']['mean']/1000:7.0f} us  p99 {p['99.000000']/1000:7.0f} us  "
      f"usr {r['usr_cpu']:5.1f}%  sys {r['sys_cpu']:5.1f}%  ctx {r['ctx']:8d}")
PY
}
run psync-qd1          --ioengine=psync
run psync-16threads    --ioengine=psync --numjobs=16 --thread
run libaio-qd32        --ioengine=libaio --iodepth=32
run io_uring-qd1       --ioengine=io_uring --iodepth=1
run io_uring-qd32      --ioengine=io_uring --iodepth=32
run io_uring-qd32-fixed --ioengine=io_uring --iodepth=32 --fixedbufs --registerfiles
run io_uring-qd32-sqpoll --ioengine=io_uring --iodepth=32 --fixedbufs --registerfiles --sqthread_poll=1 --sqthread_poll_cpu=2

# Buffered (no O_DIRECT), page cache dropped first: libaio silently becomes synchronous, io_uring does not.
B="--filename=$F --size=4G --rw=randread --bs=4k --direct=0 --time_based --runtime=5 --group_reporting --cpus_allowed=0-1"
for e in libaio io_uring; do
  sync; echo 3 | sudo tee /proc/sys/vm/drop_caches >/dev/null
  fio --name=buffered-$e-qd32 $B --ioengine=$e --iodepth=32 --output-format=json > /tmp/fio-b-$e.json 2>/dev/null
  python3 -c "
import json; r=json.load(open('/tmp/fio-b-$e.json'))['jobs'][0]; rd=r['read']
print(f\"buffered-$e-qd32{'':10s} IOPS {rd['iops']:9.0f}  avg {rd['clat_ns']['mean']/1000:7.0f} us  usr {r['usr_cpu']:5.1f}%  sys {r['sys_cpu']:5.1f}%  ctx {r['ctx']:8d}\")"
done
