#!/usr/bin/env python3
"""Runs the measurements behind the event-loop topic and writes results.txt.

Servers are pinned to CPU 0 (CPUs 0-1 for the two-loop test), the load generator to CPUs 2-3.
Usage: python3 bench.py [models idle memory slow loops]   (default: all)
"""
import os, re, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = open(os.path.join(HERE, 'results.txt'), 'a')

def log(s):
    print(s, flush=True); OUT.write(s + '\n'); OUT.flush()

def build():
    for src, extra in [('echo_epoll', []), ('echo_threads', ['-pthread']), ('echo_selectpoll', []), ('loadgen', ['-pthread']), ('waitcost', [])]:
        subprocess.run(['gcc', '-O2', '-o', src, src + '.c'] + extra, cwd=HERE, check=True)

SERVERS = {
    'epoll': lambda p: ['./echo_epoll', str(p)],
    'epoll-et': lambda p: ['./echo_epoll', str(p), '-e'],
    'threads': lambda p: ['./echo_threads', str(p)],
    'select': lambda p: ['./echo_selectpoll', str(p), 'select'],
    'poll': lambda p: ['./echo_selectpoll', str(p), 'poll'],
}

def start(cmd, cpus='0'):
    p = subprocess.Popen(['taskset', '-c', cpus] + cmd, cwd=HERE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.4)
    return p

def cpu_ticks(pid):
    # process-wide utime + stime; includes threads that have already exited
    f = open(f'/proc/{pid}/stat').read().rsplit(')', 1)[1].split()
    return int(f[11]) + int(f[12])

def status(pid):
    s = open(f'/proc/{pid}/status').read()
    rss = int(re.search(r'VmRSS:\s+(\d+)', s).group(1))
    thr = int(re.search(r'Threads:\s+(\d+)', s).group(1))
    return rss, thr

def kernel_stack_kb():
    return int(re.search(r'KernelStack:\s+(\d+)', open('/proc/meminfo').read()).group(1))

def load(port, conns=50, idle=0, secs=8, msg=64, threads=2, sample=None):
    cmd = ['taskset', '-c', '2,3', './loadgen', '-p', str(port), '-c', str(conns), '-t', str(threads), '-d', str(secs), '-s', str(msg), '-i', str(idle)]
    p = subprocess.Popen(cmd, cwd=HERE, stdout=subprocess.PIPE, text=True)
    extra = None
    if sample:
        time.sleep(1.5 + idle / 20000)
        extra = sample()
    out = p.communicate()[0].strip()
    return out, extra

def run_one(name, port, cpus='0', **kw):
    srv = start(SERVERS[name](port), cpus)
    ks0 = kernel_stack_kb()
    t0, c0 = time.time(), cpu_ticks(srv.pid)
    def sample():
        rss, thr = status(srv.pid)
        return rss, thr, kernel_stack_kb() - ks0
    out, extra = load(port, sample=sample, **kw)
    cpu = (cpu_ticks(srv.pid) - c0) / os.sysconf('SC_CLK_TCK') / (time.time() - t0) * 100
    srv.kill(); srv.wait()
    return out, extra, cpu

def models():
    log('\n## models: 50 active connections, 64-byte ping-pong, server on one core (median of 3)')
    for i, name in enumerate(['epoll', 'epoll-et', 'threads', 'poll', 'select']):
        runs = []
        for r in range(3):
            out, _, cpu = run_one(name, 9100 + i * 10 + r)
            runs.append((float(out.split()[1]), out, cpu))
        runs.sort()
        log(f'{name:9s} {runs[1][1]}  server CPU {runs[1][2]:.0f}%')

def idle():
    log('\n## idle: 10 active connections plus N idle ones (median of 3)')
    for name, ns in [('select', [0, 900]), ('poll', [0, 1000, 10000]), ('epoll', [0, 1000, 10000])]:
        for n in ns:
            runs = []
            for r in range(3):
                out, _, cpu = run_one(name, 9200 + n % 997 + r + len(name) * 7, conns=10, idle=n, secs=6)
                runs.append((float(out.split()[1]), out, cpu))
            runs.sort()
            log(f'{name:7s} idle {n:6d}: {runs[1][1]}  server CPU {runs[1][2]:.0f}%')

def memory():
    log('\n## memory: 10,000 open connections (9,990 idle + 10 active)')
    for i, name in enumerate(['epoll', 'threads']):
        out, (rss, thr, ks), cpu = run_one(name, 9300 + i, conns=10, idle=9990, secs=6)
        log(f'{name:8s} RSS {rss / 1024:.1f} MB, threads {thr}, kernel stacks +{ks / 1024:.1f} MB  | {out}')

def slow():
    log('\n## slow handler: every message costs 1 ms of blocking work on the loop')
    for conns in [1, 10, 50]:
        srv = start(['./echo_epoll', str(9400 + conns), '-s', '1'])
        out, _ = load(9400 + conns, conns=conns, secs=6)
        srv.kill(); srv.wait()
        log(f'{conns:3d} conns: {out}')

def loops():
    log('\n## loops: one event loop vs two (SO_REUSEPORT, one process per core), 100 connections')
    for i, (w, cpus) in enumerate([(1, '0'), (2, '0,1')]):
        srv = start(['./echo_epoll', str(9500 + i), '-w', str(w)], cpus)
        out, _ = load(9500 + i, conns=100, secs=8)
        srv.kill(); subprocess.run(['pkill', '-f', f'echo_epoll {9500 + i}']); srv.wait()
        log(f'{w} loop(s): {out}')

if __name__ == '__main__':
    import resource
    resource.setrlimit(resource.RLIMIT_NOFILE, (20000, 20000))
    build()
    log(f'\n# run {time.strftime("%Y-%m-%d %H:%M")}, kernel {os.uname().release}, {os.cpu_count()} vCPUs')
    for t in (sys.argv[1:] or ['models', 'idle', 'memory', 'slow', 'loops']):
        globals()[t]()
