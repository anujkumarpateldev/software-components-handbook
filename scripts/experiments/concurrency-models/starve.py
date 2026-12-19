# Open N connections to an echo server, send one message on each, and count how many get an echo
# within 2 seconds. Shows that a prefork (or fixed-pool, blocking) server serves only as many
# clients at once as it has workers.   python3 starve.py PORT N
import socket, sys, time, select
port, n = int(sys.argv[1]), int(sys.argv[2])
socks = [socket.create_connection(("127.0.0.1", port)) for _ in range(n)]
for s in socks: s.sendall(b"ping")
got, deadline = set(), time.time() + 2
while time.time() < deadline and len(got) < n:
    r, _, _ = select.select([s for s in socks if s not in got], [], [], 0.1)
    for s in r:
        if s.recv(16): got.add(s)
print(f"port {port}: {len(got)} of {n} connections answered within 2 s")
