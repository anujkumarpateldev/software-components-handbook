#!/usr/bin/env python3
"""Tomcat internals benchmark: where a request's time goes, and what limits throughput.

Start the app first, pinned to CPUs 0-1 (Spring Boot 4.2, embedded Tomcat 11, default settings):
    taskset -c 0,1 java -Xms512m -Xmx512m -jar app/target/tomcat-internals-1.0.jar
Then run:  python3 bench.py <java pid>
wrk runs on CPUs 2-3. GET /orders/{id}?dbMs=N waits N ms (a stand-in for a blocking JDBC call).
Process CPU comes from /proc/<pid>/stat; per-request servlet CPU from ThreadMXBean (see App.java).
"""
import json
import os
import re
import socket
import subprocess
import sys
import time
import urllib.request

PID = int(sys.argv[1])
BASE = 'http://127.0.0.1:8080'
TICK = os.sysconf('SC_CLK_TCK')


def cpu_seconds():
    fields = open(f'/proc/{PID}/stat').read().rsplit(')', 1)[1].split()
    return (int(fields[11]) + int(fields[12])) / TICK  # utime + stime


def stats(reset=False):
    with urllib.request.urlopen(f'{BASE}/stats?reset={str(reset).lower()}') as r:
        return json.load(r)


def to_ms(v):
    n = float(re.match(r'[\d.]+', v).group())
    return n / 1000 if v.endswith('us') else n * 1000 if v.endswith('s') and not v.endswith('ms') else n


def wrk(db_ms, conns, secs=15):
    stats(reset=True)
    c0, t0 = cpu_seconds(), time.time()
    out = subprocess.run(['taskset', '-c', '2,3', 'wrk', f'-t{min(2, conns)}', f'-c{conns}', f'-d{secs}s', '--latency',
                          f'{BASE}/orders/42?dbMs={db_ms}'], capture_output=True, text=True).stdout
    cpu, wall = cpu_seconds() - c0, time.time() - t0
    s = stats()
    rps = float(re.search(r'Requests/sec:\s+([\d.]+)', out).group(1))
    p50 = to_ms(re.search(r'^\s+50%\s+(\S+)', out, re.M).group(1))
    p99 = to_ms(re.search(r'^\s+99%\s+(\S+)', out, re.M).group(1))
    reqs = int(re.search(r'(\d+) requests in', out).group(1))
    return {
        'dbMs': db_ms, 'connections': conns, 'req/s': round(rps), 'p50 ms': round(p50, 2), 'p99 ms': round(p99, 2),
        'process CPU per request us': round(cpu / reqs * 1e6, 1),
        'CPU used of 2 cores %': round(cpu / wall / 2 * 100),
        'servlet CPU us (avg)': round(s['servletCpuUsAvg'], 1),
        'servlet wall ms (avg)': round(s['servletWallUsAvg'] / 1000, 3),
        'worker threads': s['currentThreadCount'],
    }


def idle_connections(n):
    """Open n keep-alive connections, send one request on each, then leave them idle."""
    socks = []
    for i in range(n):
        s = socket.create_connection(('127.0.0.1', 8080))
        s.sendall(f'GET /orders/{i} HTTP/1.1\r\nHost: x\r\n\r\n'.encode())
        socks.append(s)
    time.sleep(1)
    for s in socks:
        s.recv(65536)
    time.sleep(2)
    st = stats()
    rss_kb = int(re.search(r'VmRSS:\s+(\d+)', open(f'/proc/{PID}/status').read()).group(1))
    for s in socks:
        s.close()
    return {'idle keep-alive connections': n, 'Tomcat connectionCount': st['connectionCount'],
            'worker threads': st['currentThreadCount'], 'busy workers': st['currentThreadsBusy'],
            'JVM threads': st['jvmThreads'], 'RSS MB': round(rss_kb / 1024)}


if __name__ == '__main__':
    print('settings', {k: stats()[k] for k in ['maxThreads', 'maxConnections', 'acceptCount', 'connectionTimeout',
                                               'keepAliveTimeout', 'maxKeepAliveRequests', 'tomcatVersion', 'javaVersion']})
    print('warm-up', wrk(0, 50, 20))
    wrk(4, 50, 10)
    results = [wrk(0, 50), wrk(4, 1), wrk(4, 50), wrk(4, 400), wrk(40, 400), wrk(40, 1000)]
    for r in results:
        print(json.dumps(r))
    time.sleep(3)
    print(json.dumps(idle_connections(0)))
    print(json.dumps(idle_connections(5000)))
