#!/usr/bin/env python3
"""Measure the RabbitMQ behaviour the topic describes, with RabbitMQ's own load generator (PerfTest).

Every test starts fresh nodes in /tmp/rmq-bench. Brokers are pinned to CPUs 0-1 and PerfTest to CPUs 2-3.
Needs: rabbitmq-server (tested with 3.12.1 from Ubuntu), Java 21, and java/target/rabbitmq-java-bench-1.0.jar
(cd java && mvn -q package), which bundles PerfTest 2.22.1.

Usage: python3 bench.py [test ...]   tests: throughput latency cluster backlog alarm
"""
import os
import re
import shutil
import subprocess
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
JAR = os.path.join(HERE, 'java', 'target', 'rabbitmq-java-bench-1.0.jar')
BASE = '/tmp/rmq-bench'
BIN = '/usr/lib/rabbitmq/bin'
ENV = {'PATH': f'{BIN}:/usr/bin:/bin', 'HOME': BASE}


def node_env(i):
    d = f'{BASE}/n{i}'
    return dict(ENV, RABBITMQ_NODENAME=f'rabbit{i}@localhost', RABBITMQ_NODE_PORT=str(5671 + i),
                RABBITMQ_DIST_PORT=str(25671 + i), RABBITMQ_MNESIA_BASE=f'{d}/mnesia', RABBITMQ_LOG_BASE=f'{d}/log',
                RABBITMQ_CONFIG_FILE=f'{d}/rabbitmq', RABBITMQ_ENABLED_PLUGINS_FILE=f'{d}/enabled_plugins',
                RABBITMQ_PID_FILE=f'{d}/pid')


def ctl(i, *args):
    return subprocess.run([f'{BIN}/rabbitmqctl', '-n', f'rabbit{i}@localhost', *args], env=node_env(i),
                          capture_output=True, text=True, timeout=120).stdout


def stop_all():
    subprocess.run(['pkill', '-f', 'beam.smp.*rabbit'], capture_output=True)
    time.sleep(3)


def start(n=1, conf=''):
    stop_all()
    shutil.rmtree(BASE, ignore_errors=True)
    os.makedirs(BASE)
    with open(f'{BASE}/.erlang.cookie', 'w') as f:
        f.write('BENCHCOOKIE')
    os.chmod(f'{BASE}/.erlang.cookie', 0o400)
    for i in range(1, n + 1):
        d = f'{BASE}/n{i}'
        os.makedirs(d)
        open(f'{d}/enabled_plugins', 'w').write('[].\n')
        open(f'{d}/rabbitmq.conf', 'w').write(f'listeners.tcp.default = {5671 + i}\nloopback_users = none\n{conf}\n')
        subprocess.Popen(['taskset', '-c', '0,1', f'{BIN}/rabbitmq-server'], env=node_env(i),
                         stdout=open(f'{d}/stdout.log', 'w'), stderr=subprocess.STDOUT)
    for i in range(1, n + 1):
        # await_startup fails at once until the node has registered with epmd, so retry it
        for _ in range(60):
            if subprocess.run([f'{BIN}/rabbitmqctl', '-n', f'rabbit{i}@localhost', 'await_startup'], env=node_env(i),
                              capture_output=True, timeout=120).returncode == 0:
                break
            time.sleep(1)
    for i in range(2, n + 1):
        ctl(i, 'stop_app')
        ctl(i, 'join_cluster', 'rabbit1@localhost')
        ctl(i, 'start_app')
    if n > 1:
        print('  cluster:', re.findall(r'rabbit\d@localhost', ctl(1, 'cluster_status').split('Running Nodes')[1])[:n])


def perftest(*args, uri='amqp://guest:guest@localhost:5672', every=False):
    cmd = ['taskset', '-c', '2,3', 'java', '-cp', JAR, 'com.rabbitmq.perf.PerfTest', '-h', uri, *map(str, args)]
    out = subprocess.run(cmd, env=dict(ENV, HOME='/tmp'), capture_output=True, text=True, timeout=900).stdout
    res = {}
    m = re.search(r'sending rate avg: (\d+)', out)
    res['sent'] = int(m.group(1)) if m else 0
    m = re.search(r'receiving rate avg: (\d+)', out)
    res['recv'] = int(m.group(1)) if m else 0
    m = re.search(r'consumer latency min/median/75th/95th/99th (\d+)/(\d+)/(\d+)/(\d+)/(\d+)', out)
    if m:
        res['p50_ms'], res['p95_ms'], res['p99_ms'] = (int(m.group(k)) / 1000 for k in (2, 4, 5))
    if every:
        res['per_second'] = [(float(t), int(s), int(r)) for t, s, r in
                             re.findall(r'time (\d+\.\d+) s, sent: (\d+) msg/s, received: (\d+) msg/s', out)]
    return res


def show(label, r):
    lat = f"  p50 {r['p50_ms']:.2f} ms  p95 {r['p95_ms']:.2f} ms  p99 {r['p99_ms']:.2f} ms" if 'p50_ms' in r else ''
    print(f'  {label:<62} sent {r["sent"]:>7,}/s  received {r["recv"]:>7,}/s{lat}', flush=True)


def throughput():
    print('# Throughput: 1 producer, 1 consumer, 1 KB messages, 20 s, one node on 2 cores')
    start()
    show('classic, transient, auto-ack', perftest('-x', 1, '-y', 1, '-s', 1000, '-z', 20, '-a', '-u', 'q', '-ad', 'true'))
    show('classic, transient, confirms (1000 in flight), manual ack, prefetch 1000',
         perftest('-x', 1, '-y', 1, '-s', 1000, '-z', 20, '-c', 1000, '-q', 1000, '-u', 'q', '-ad', 'true'))
    show('classic durable, persistent, confirms, manual ack, prefetch 1000',
         perftest('-x', 1, '-y', 1, '-s', 1000, '-z', 20, '-c', 1000, '-q', 1000, '-f', 'persistent', '-u', 'qd', '-ad', 'false'))
    show('quorum (1 node), confirms, manual ack, prefetch 1000',
         perftest('-x', 1, '-y', 1, '-s', 1000, '-z', 20, '-c', 1000, '-q', 1000, '-f', 'persistent', '-qq', '-u', 'qq', '-ad', 'false'))
    show('stream (1 node), confirms, prefetch 1000',
         perftest('-x', 1, '-y', 1, '-s', 1000, '-z', 20, '-c', 1000, '-q', 1000, '-sq', '-u', 'st', '-ad', 'false'))
    show('classic, persistent, confirms, prefetch 1 (consumer bound)',
         perftest('-x', 1, '-y', 1, '-s', 1000, '-z', 20, '-c', 1000, '-q', 1, '-f', 'persistent', '-u', 'qp', '-ad', 'false'))


def latency():
    print('# Latency at a steady 1,000 msg/s, 1 KB, 30 s, one node')
    start()
    show('classic, transient, auto-ack', perftest('-x', 1, '-y', 1, '-s', 1000, '-z', 30, '-r', 1000, '-a', '-u', 'l1', '-ad', 'true'))
    show('classic durable, persistent, confirms, manual ack',
         perftest('-x', 1, '-y', 1, '-s', 1000, '-z', 30, '-r', 1000, '-c', 100, '-q', 100, '-f', 'persistent', '-u', 'l2', '-ad', 'false'))
    show('quorum (1 node), confirms, manual ack',
         perftest('-x', 1, '-y', 1, '-s', 1000, '-z', 30, '-r', 1000, '-c', 100, '-q', 100, '-f', 'persistent', '-qq', '-u', 'l3', '-ad', 'false'))


def cluster():
    print('# Three nodes on the same 2 cores (loopback network): replication cost, 1 KB')
    start(3)
    show('classic on one node, persistent, confirms, max rate',
         perftest('-x', 1, '-y', 1, '-s', 1000, '-z', 20, '-c', 1000, '-q', 1000, '-f', 'persistent', '-u', 'c1', '-ad', 'false'))
    show('quorum, 3 replicas, confirms, max rate',
         perftest('-x', 1, '-y', 1, '-s', 1000, '-z', 20, '-c', 1000, '-q', 1000, '-f', 'persistent', '-qq', '-u', 'q3', '-ad', 'false'))
    show('quorum, 3 replicas, steady 1,000 msg/s',
         perftest('-x', 1, '-y', 1, '-s', 1000, '-z', 30, '-r', 1000, '-c', 100, '-q', 100, '-f', 'persistent', '-qq', '-u', 'q3l', '-ad', 'false'))
    show('classic on one node, steady 1,000 msg/s',
         perftest('-x', 1, '-y', 1, '-s', 1000, '-z', 30, '-r', 1000, '-c', 100, '-q', 100, '-f', 'persistent', '-u', 'c1l', '-ad', 'false'))
    print('  quorum queue members:', [l for l in ctl(1, 'list_queues', 'name', 'type', 'members').splitlines() if 'quorum' in l])


def mem_mb():
    out = ctl(1, 'status')
    m = re.search(r'Total memory used: ([\d.]+) gb', out)
    return float(m.group(1)) * 1024 if m else -1


def backlog():
    print('# Backlog: 1,000,000 persistent 1 KB messages, no consumer, then one consumer drains it')
    start()
    for kind, extra in (('classic', []), ('quorum', ['-qq'])):
        base = mem_mb()
        r = perftest('-x', 1, '-y', 0, '-s', 1000, '-C', 1_000_000, '-c', 1000, '-f', 'persistent', '-u', f'b-{kind}', '-ad', 'false', *extra)
        time.sleep(5)
        q = ctl(1, 'list_queues', 'name', 'messages', 'memory').strip().splitlines()
        disk = subprocess.run(['du', '-sm', f'{BASE}/n1/mnesia'], capture_output=True, text=True).stdout.split()[0]
        print(f'  {kind}: published at {r["sent"]:,}/s; node memory {base:.0f} -> {mem_mb():.0f} MB; '
              f'queue {[l for l in q if kind in l]}; data dir {disk} MB', flush=True)
        r = perftest('-x', 0, '-y', 1, '-D', 1_000_000, '-q', 1000, '-f', 'persistent', '-u', f'b-{kind}', '-ad', 'false', *extra)
        print(f'  {kind}: drained at {r["recv"]:,}/s', flush=True)


def alarm():
    print('# Flow control: producer at 5,000 msg/s; a disk alarm blocks every publisher from 10 s to 20 s')
    start()

    def trigger():
        time.sleep(10)
        ctl(1, 'set_disk_free_limit', '10000GB')
        time.sleep(10)
        ctl(1, 'set_disk_free_limit', '50MB')
    threading.Thread(target=trigger, daemon=True).start()
    r = perftest('-x', 1, '-y', 1, '-s', 1000, '-z', 30, '-r', 5000, '-a', '-u', 'al', '-ad', 'true', every=True)
    for t, s, rcv in r['per_second']:
        print(f'  {t:5.1f} s  sent {s:>6,}/s  received {rcv:>6,}/s')
    print('  alarms in log:', subprocess.run(['grep', '-c', 'alarm', f'{BASE}/n1/log/rabbit1@localhost.log'],
                                             capture_output=True, text=True).stdout.strip())


if __name__ == '__main__':
    print('RabbitMQ', re.search(r'\d+\.\d+\.\d+', subprocess.run(['dpkg-query', '-W', 'rabbitmq-server'], capture_output=True,
                                                                 text=True).stdout).group(0),
          '| PerfTest 2.22.1 | broker on CPUs 0-1, load on CPUs 2-3 |', time.strftime('%Y-%m-%d'))
    try:
        for t in sys.argv[1:] or ['throughput', 'latency', 'cluster', 'backlog', 'alarm']:
            globals()[t]()
    finally:
        stop_all()
