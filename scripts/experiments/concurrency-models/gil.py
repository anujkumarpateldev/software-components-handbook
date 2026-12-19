# CPU-bound work on 4 threads vs 4 processes vs 1 thread. Shows the GIL on a default CPython build.
#   python3 gil.py
import sys, sysconfig, time, threading, multiprocessing as mp
def work(n=6_000_000):
    s = 0
    for i in range(n): s += i * i
    return s
def timed(label, fn):
    t0 = time.perf_counter(); fn(); print(f"{label:32s} {time.perf_counter() - t0:6.2f} s")
def threads(k):
    ts = [threading.Thread(target=work) for _ in range(k)]
    [t.start() for t in ts]; [t.join() for t in ts]
def procs(k):
    with mp.Pool(k) as p: p.map(work, [6_000_000] * k)
if __name__ == "__main__":
    gil = getattr(sys, "_is_gil_enabled", lambda: True)()
    print(f"Python {sys.version.split()[0]}, free-threaded build: {bool(sysconfig.get_config_var('Py_GIL_DISABLED'))}, GIL enabled: {gil}")
    timed("1 x work, 1 thread", lambda: work())
    timed("4 x work, 4 threads", lambda: threads(4))
    timed("4 x work, 4 processes", lambda: procs(4))
