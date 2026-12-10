#!/usr/bin/env python3
"""Redis benchmarks for the Redis topic. Run on a 4-vCPU VM; needs redis-server, redis-cli, redis-benchmark.

Redis runs on CPU 0 (CPUs 0-1 for the io-threads test), redis-benchmark on CPUs 2-3.
Every test starts a fresh server on port 6400 with persistence off unless the test is about persistence.
Usage: python3 bench.py [test ...]    tests: throughput iothreads memory slow persistence
"""
import os
import re
import shutil
import subprocess
import sys
import time

PORT = '6400'
DIR = '/tmp/redis-bench'


def sh(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, text=True, **kw).stdout


def cli(*args):
    return sh(['redis-cli', '-p', PORT, *map(str, args)]).strip()


def info(field):
    m = re.search(rf'^{field}:(\S+)', cli('INFO', 'all'), re.M)
    return m.group(1) if m else None


def start(cpus='0', *conf):
    stop()
    shutil.rmtree(DIR, ignore_errors=True)
    os.makedirs(DIR)
    subprocess.run(['taskset', '-c', cpus, 'redis-server', '--port', PORT, '--dir', DIR, '--daemonize', 'yes',
                    '--save', '', '--appendonly', 'no', '--enable-debug-command', 'yes', '--logfile', f'{DIR}/redis.log', *conf], check=True)
    for _ in range(50):
        if cli('PING') == 'PONG':
            return
        time.sleep(0.1)
    raise SystemExit('redis did not start')


def stop():
    sh(['redis-cli', '-p', PORT, 'SHUTDOWN', 'NOSAVE'])
    time.sleep(0.5)


def pid():
    return int(info('process_id'))


def cpu_seconds(p):
    f = open(f'/proc/{p}/stat').read().rsplit(')', 1)[1].split()
    return (int(f[11]) + int(f[12])) / os.sysconf('SC_CLK_TCK')


def bench(tests, clients=50, n=2_000_000, pipeline=1, threads=2, extra=()):
    """Run redis-benchmark; return {test: (rps, p50 ms, p99 ms)} and server CPU %."""
    p = pid()
    c0, t0 = cpu_seconds(p), time.time()
    out = sh(['taskset', '-c', '2,3', 'redis-benchmark', '-p', PORT, '-c', str(clients), '-n', str(n), '-P', str(pipeline),
              '--threads', str(threads), '-r', '1000000', '-d', '100', '-t', tests, '--csv', *extra])
    cpu = (cpu_seconds(p) - c0) / (time.time() - t0) * 100
    res = {}
    for line in out.splitlines()[1:]:
        cols = [c.strip('"') for c in line.split(',')]
        res[cols[0]] = (round(float(cols[1])), float(cols[4]), float(cols[6]))
    return res, round(cpu)


def throughput():
    print('## Throughput, one Redis on one core, 100-byte values, 1M random keys')
    start('0')
    bench('set', n=1_000_000)  # warm up and fill
    for pl in (1, 16):
        res, cpu = bench('get,set', pipeline=pl)
        print(f'pipeline {pl:>2}: {res}  server CPU {cpu}%')
    res, cpu = bench('get', clients=1, n=200_000, threads=1)
    print(f'one client, no pipeline: {res}  server CPU {cpu}%')
    print('used_memory', info('used_memory_human'))


def iothreads():
    print('## io-threads: Redis on CPUs 0-1')
    for threads in (1, 2):
        conf = ['--io-threads', str(threads), '--io-threads-do-reads', 'yes']
        start('0,1', *conf)
        bench('set', n=1_000_000)
        res, cpu = bench('get,set', clients=100)
        print(f'io-threads {threads}: {res}  server CPU {cpu}%')


def memory():
    print('## Memory per key')
    start('0')
    base = int(info('used_memory'))
    cli('DEBUG', 'POPULATE', 1_000_000, 'key', 50)
    used = int(info('used_memory'))
    print(f'1M string keys, 50-byte values: {(used - base) / 1e6:.1f} bytes per key ({(used - base) / 2**20:.0f} MB)')
    start('0')
    base = int(info('used_memory'))
    # 10,000 hashes x 100 fields, each value 50 bytes: the same 1M values, grouped
    script = "for i=1,10000 do local k='h:'..i for f=1,100 do redis.call('HSET', k, 'f'..f, string.rep('x', 50)) end end return 1"
    cli('EVAL', script, 0)
    used = int(info('used_memory'))
    print(f'1M fields in 10,000 small hashes (listpack): {(used - base) / 1e6:.1f} bytes per field ({(used - base) / 2**20:.0f} MB)')
    print('encoding of h:1:', cli('OBJECT', 'ENCODING', 'h:1'))


def slow():
    print('## Slow commands block everyone: 1M keys on one core')
    start('0')
    cli('DEBUG', 'POPULATE', 1_000_000, 'key', 100)
    for cmd in (['KEYS', '*'], ['SCAN', 0, 'COUNT', 1000]):
        t = time.perf_counter()
        sh(['redis-cli', '-p', PORT, *map(str, cmd)])
        print(cmd[0], f'{(time.perf_counter() - t) * 1000:.1f} ms (client side, includes transfer)')
    cli('CONFIG', 'SET', 'slowlog-log-slower-than', 0)
    cli('SLOWLOG', 'RESET')
    sh(['redis-cli', '-p', PORT, 'KEYS', '*'])
    print('KEYS * server time:', cli('SLOWLOG', 'GET', 1).splitlines()[2], 'µs')
    # another client sends PING in a loop while KEYS * runs: its worst wait
    import socket, threading
    s = socket.create_connection(('127.0.0.1', int(PORT)))
    worst, stop_flag = [0.0], [False]

    def pinger():
        while not stop_flag[0]:
            t = time.perf_counter()
            s.sendall(b'PING\r\n')
            s.recv(64)
            worst[0] = max(worst[0], time.perf_counter() - t)
    th = threading.Thread(target=pinger)
    th.start()
    time.sleep(0.5)
    normal = worst[0]
    sh(['redis-cli', '-p', PORT, 'KEYS', '*'])
    time.sleep(0.2)
    stop_flag[0] = True
    th.join()
    print(f'PING from another client: worst {normal * 1000:.2f} ms before, {worst[0] * 1000:.1f} ms while KEYS * ran')
    # one big hash: DEL vs UNLINK
    for cmd in ('DEL', 'UNLINK'):
        cli('EVAL', "for i=1,2000000 do redis.call('HSET', 'big', i, 'v') end return 1", 0)
        cli('SLOWLOG', 'RESET')
        cli(cmd, 'big')
        print(f'{cmd} of a 2M-field hash, server time:', cli('SLOWLOG', 'GET', 1).splitlines()[2], 'µs')


def persistence():
    print('## Persistence')
    start('0', '--save', '', '--appendonly', 'no')
    cli('DEBUG', 'POPULATE', 5_000_000, 'key', 100)
    print('dataset', info('used_memory_human'))
    cli('BGSAVE')
    res, _ = bench('set', n=500_000, extra=('-r', '5000000'))  # writes while the child is saving
    print('SET while BGSAVE runs:', res)
    while info('rdb_bgsave_in_progress') == '1':
        time.sleep(0.5)
    print('fork time (latest_fork_usec):', info('latest_fork_usec'), 'µs; RDB size', os.path.getsize(f'{DIR}/dump.rdb') // 2**20, 'MB',
          '; rdb_last_bgsave_time_sec', info('rdb_last_bgsave_time_sec'),
          '; copy-on-write during the save (rdb_last_cow_size)', int(info('rdb_last_cow_size')) // 2**20, 'MB')
    for policy in ('no-aof', 'everysec', 'always'):
        conf = ['--appendonly', 'no'] if policy == 'no-aof' else ['--appendonly', 'yes', '--appendfsync', policy]
        start('0', *conf)
        res, cpu = bench('set', n=300_000 if policy == 'always' else 1_000_000)
        print(f'AOF {policy}: {res}  server CPU {cpu}%')


if __name__ == '__main__':
    print(sh(['redis-server', '--version']).strip())
    for t in sys.argv[1:] or ['throughput', 'iothreads', 'memory', 'slow', 'persistence']:
        globals()[t]()
    stop()
