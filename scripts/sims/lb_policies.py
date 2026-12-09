"""Simulates load-balancing policies (used in the Load Balancers topic deep dive).

20 single-worker servers with FIFO queues, Poisson arrivals at 90% of total capacity,
exponential service times with mean 1. Reports mean and p99 latency in units of the
mean service time. "stale" policies decide from a snapshot of queue lengths that is
refreshed every `stale` time units, like many load balancers sharing delayed metrics.

Run: python3 scripts/sims/lb_policies.py
"""
import random, heapq, statistics
def run(policy, n=20, load=0.9, N=200000, stale=1.0, seed=1):
    rnd = random.Random(seed)
    lam = load * n
    t = 0.0
    free_at = [0.0]*n           # FIFO single-server queues: time server becomes free
    outstanding = [[] for _ in range(n)]  # completion times (to compute queue length)
    snap = [0]*n; snap_t = -1e9
    rr = rnd.randrange(n)
    lat = []
    def qlen(i, now):
        o = outstanding[i]
        while o and o[0] <= now: heapq.heappop(o)
        return len(o)
    for _ in range(N):
        t += rnd.expovariate(lam)
        if policy == 'random': i = rnd.randrange(n)
        elif policy == 'round_robin': i = rr; rr = (rr+1) % n
        elif policy in ('least_stale','p2c_stale'):
            if t - snap_t >= stale:
                snap = [qlen(k, t) for k in range(n)]; snap_t = t
            if policy == 'least_stale':
                m = min(snap); i = rnd.choice([k for k in range(n) if snap[k]==m])
            else:
                a, b = rnd.sample(range(n), 2); i = a if snap[a] <= snap[b] else b
            snap[i] += 0  # stale: snapshot not updated by our own choices
        elif policy == 'p2c':
            a, b = rnd.sample(range(n), 2); i = a if qlen(a,t) <= qlen(b,t) else b
        elif policy == 'least':
            ls = [qlen(k,t) for k in range(n)]; m=min(ls); i = rnd.choice([k for k in range(n) if ls[k]==m])
        s = rnd.expovariate(1.0)
        start = max(t, free_at[i]); end = start + s; free_at[i] = end
        heapq.heappush(outstanding[i], end)
        lat.append(end - t)
    lat.sort()
    return statistics.mean(lat), lat[int(0.99*len(lat))]
if __name__ == "__main__":
    for p in ["random", "round_robin", "p2c", "least"]:
        m, p99 = run(p)
        print(f"{p:24s} mean={m:6.2f} p99={p99:6.2f}")
    for st in [0.5, 2, 5]:
        for p in ["least_stale", "p2c_stale"]:
            m, p99 = run(p, stale=st)
            print(f"{p + ' stale=' + str(st):24s} mean={m:6.2f} p99={p99:6.2f}")
