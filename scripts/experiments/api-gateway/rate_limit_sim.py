"""Rate-limit algorithms under the same attack: what is the most traffic each lets through in one second?

Limit: 100 requests per second per client. The client is adversarial: it knows the algorithm and
sends requests at the worst moment for the gateway. We replay one traffic pattern per algorithm and
measure the maximum number of requests accepted in any sliding 1-second span (what the backend
actually feels).

run: python3 rate_limit_sim.py
"""
from collections import deque

LIMIT = 100          # requests per second
WINDOW = 1.0         # seconds


class FixedWindow:
    """Counter per calendar second (Redis INCR + EXPIRE). Resets at each boundary."""
    def __init__(self):
        self.window, self.count = None, 0

    def allow(self, t):
        w = int(t // WINDOW)
        if w != self.window:
            self.window, self.count = w, 0
        if self.count < LIMIT:
            self.count += 1
            return True
        return False


class SlidingLog:
    """Exact: remember every accepted timestamp in the last second (Redis sorted set)."""
    def __init__(self):
        self.log = deque()

    def allow(self, t):
        while self.log and self.log[0] <= t - WINDOW:
            self.log.popleft()
        if len(self.log) < LIMIT:
            self.log.append(t)
            return True
        return False


class SlidingWindowCounter:
    """Approximation used by many gateways: current count + previous count weighted by overlap."""
    def __init__(self):
        self.window, self.cur, self.prev = None, 0, 0

    def allow(self, t):
        w = int(t // WINDOW)
        if w != self.window:
            self.prev = self.cur if self.window == w - 1 else 0
            self.window, self.cur = w, 0
        elapsed = (t % WINDOW) / WINDOW
        if self.prev * (1 - elapsed) + self.cur < LIMIT:
            self.cur += 1
            return True
        return False


class TokenBucket:
    """Refill LIMIT tokens per second, bucket holds `burst` tokens (Nginx limit_req, Envoy, SCG)."""
    def __init__(self, burst):
        self.burst, self.tokens, self.last = burst, burst, 0.0

    def allow(self, t):
        self.tokens = min(self.burst, self.tokens + (t - self.last) * LIMIT)
        self.last = t
        if self.tokens >= 1:
            self.tokens -= 1
            return True
        return False


def attack():
    """Idle, then a flood just before a window boundary and another just after it, then steady 1,000 r/s."""
    ts = []
    ts += [0.95 + i * 0.0005 for i in range(100)]        # 100 requests in 0.95..1.0
    ts += [1.0 + i * 0.0005 for i in range(100)]         # 100 requests in 1.0..1.05
    ts += [1.05 + i * 0.001 for i in range(3000)]        # 1,000 r/s for 3 seconds
    return ts


def worst_second(accepted):
    worst, q = 0, deque()
    for t in accepted:
        q.append(t)
        while q[0] <= t - WINDOW:
            q.popleft()
        worst = max(worst, len(q))
    return worst


def main():
    algos = [
        ("Fixed window (per-second counter)", FixedWindow()),
        ("Sliding window counter (weighted)", SlidingWindowCounter()),
        ("Sliding log (exact)", SlidingLog()),
        ("Token bucket, burst 100", TokenBucket(100)),
        ("Token bucket, burst 20", TokenBucket(20)),
    ]
    traffic = attack()
    print(f"limit = {LIMIT} req/s; attacker sends {len(traffic)} requests\n")
    print(f"{'algorithm':38} {'accepted':>9} {'worst 1-second span':>20}")
    for name, algo in algos:
        acc = [t for t in traffic if algo.allow(t)]
        print(f"{name:38} {len(acc):9} {worst_second(acc):20}")

    # Many gateway instances, each with its own local limiter, and a round-robin load balancer.
    print("\nLocal (per-instance) token bucket, burst 100, client spreads 1,000 r/s over N instances for 3 s:")
    for n in (1, 2, 4, 8):
        buckets = [TokenBucket(100) for _ in range(n)]
        ts = [i * 0.001 for i in range(3000)]
        acc = [t for i, t in enumerate(ts) if buckets[i % n].allow(t)]
        steady = [t for t in acc if t >= 1.0]
        print(f"  {n} instance(s): {len(steady) / 2:.0f} req/s accepted in steady state (intended {LIMIT})")


if __name__ == "__main__":
    main()
