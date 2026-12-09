"""Open N idle HTTP keep-alive connections to a port and hold them; print nginx worker RSS before/after."""
import socket, subprocess, sys, time

port, n = int(sys.argv[1]), int(sys.argv[2])

def rss():
    pid = subprocess.check_output(["pgrep", "-f", "nginx: worker"]).split()[0].decode()
    for line in open(f"/proc/{pid}/status"):
        if line.startswith("VmRSS"):
            return int(line.split()[1])

before = rss()
socks = []
for i in range(n):
    s = socket.create_connection(("127.0.0.1", port))
    s.sendall(b"GET /1k.html HTTP/1.1\r\nHost: x\r\n\r\n")  # one request, then stay idle on keep-alive
    socks.append(s)
time.sleep(1)
for s in socks:
    s.recv(4096)
time.sleep(2)
after = rss()
print(f"{n} idle keep-alive connections: nginx worker RSS {before} KB -> {after} KB, "
      f"about {(after - before) / n:.2f} KB per connection")
