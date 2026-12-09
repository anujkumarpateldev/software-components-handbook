"""Opens N slow uploads, then measures latency of fast GETs while they run.

usage: python3 slow_clients.py PORT N_SLOW BODY_BYTES BYTES_PER_SEC
Each slow client sends a POST /upload with Content-Length BODY_BYTES, trickling the
body at BYTES_PER_SEC. One second after they start, a fast client sends 5 GET /fast
requests sequentially (new connection each) and prints each latency.
"""
import socket, sys, threading, time

port, n, body, rate = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])

def slow():
    s = socket.create_connection(("127.0.0.1", port))
    s.sendall(f"POST /upload HTTP/1.1\r\nHost: x\r\nContent-Length: {body}\r\nConnection: close\r\n\r\n".encode())
    chunk = max(1, rate // 10)
    sent = 0
    while sent < body:
        k = min(chunk, body - sent)
        s.sendall(b"a" * k); sent += k
        time.sleep(0.1)
    s.recv(1024); s.close()

threads = [threading.Thread(target=slow) for _ in range(n)]
t0 = time.time()
for t in threads: t.start()
time.sleep(1.0)
lat = []
for i in range(5):
    a = time.time()
    s = socket.create_connection(("127.0.0.1", port))
    s.sendall(b"GET /fast HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n")
    data = b""
    while True:
        d = s.recv(4096)
        if not d: break
        data += d
    s.close()
    lat.append((time.time() - a) * 1000)
for t in threads: t.join()
print("fast GET latencies ms:", [round(x, 1) for x in lat], "| slow uploads took", round(time.time() - t0, 1), "s")
