"""Open N idle HTTP keep-alive connections to a port and report the server's memory (PSS) before and after.

usage: python3 idle_pss.py <port> <connections> <process-name-pattern>
PSS (proportional set size) splits shared pages between processes, so summing it over many
processes (Apache prefork children) gives a fair total. Needs ulimit -n above <connections>.
"""
import socket, subprocess, sys, time

port, n, pattern = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]


def pss_kb():
    pids = subprocess.check_output(["pgrep", "-f", pattern]).split()
    total = 0
    for pid in pids:
        try:
            for line in open(f"/proc/{pid.decode()}/smaps_rollup"):
                if line.startswith("Pss:"):
                    total += int(line.split()[1])
        except FileNotFoundError:
            pass
    return total, len(pids)


before, procs_before = pss_kb()
socks = []
for i in range(n):
    s = socket.create_connection(("127.0.0.1", port))
    s.sendall(b"GET /1k.html HTTP/1.1\r\nHost: x\r\n\r\n")  # one request, then idle on keep-alive
    socks.append(s)
time.sleep(2)
for s in socks:
    s.recv(4096)
time.sleep(3)
after, procs_after = pss_kb()
print(f"{n} idle keep-alive connections on :{port}: {procs_before} -> {procs_after} processes, "
      f"PSS {before} KB -> {after} KB, about {(after - before) / n:.1f} KB per connection")
