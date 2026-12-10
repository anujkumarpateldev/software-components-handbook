# Tomcat internals: where a request's time goes

Numbers behind the Tomcat timeline figure and the deep dive "Where does a request's time go, and what really limits Tomcat?".

## Setup

- Spring Boot 4.2.0, embedded Tomcat 11.0.27, Java 21.0.13, all Tomcat defaults
  (`maxThreads` 200, `maxConnections` 8,192, `acceptCount` 100, `keepAliveTimeout` 60 s, read from Tomcat's MBeans).
- Intel Xeon @ 2.10 GHz, 4 vCPUs. The app is pinned to CPUs 0-1, `wrk` to CPUs 2-3.
- `GET /orders/{id}?dbMs=N` sleeps N ms (a stand-in for a blocking JDBC call) and returns a small JSON order.
- A servlet filter records the worker thread's CPU time (`ThreadMXBean`) and wall time inside the servlet.
  Process CPU per request is `utime + stime` from `/proc/<pid>/stat` divided by the requests served.

## Run

```sh
cd app && mvn -q package -DskipTests
taskset -c 0,1 java -Xms512m -Xmx512m -jar target/tomcat-internals-1.0.jar &
cd .. && python3 bench.py <java pid>
```

## Results (`results.txt`)

| Wait | Connections | req/s | p50 | CPU of 2 cores | Process CPU / request | Threads |
|---|---|---|---|---|---|---|
| 0 ms | 50 | 38,338 | 1.19 ms | 83% | 44 µs | 53 |
| 4 ms | 50 | 10,883 | 4.46 ms | 51% | 93 µs | 53 |
| 4 ms | 400 | 28,842 | 13.1 ms | 93% | 65 µs | 200 |
| 40 ms | 400 | 4,910 | 81.9 ms | 27% | 111 µs | 200 |
| 40 ms | 1,000 | 4,916 | 213 ms | 26% | 107 µs | 200 |

- With a 4 ms wait the servlet held the thread for 4.27 ms on average and used 35 µs of that thread's CPU.
- With a 40 ms wait, throughput sits at maxThreads ÷ hold time = 200 ÷ 40.5 ms ≈ 4,940 req/s. More connections only add queueing.
- 5,000 idle keep-alive connections: Tomcat `connectionCount` 5,002, still 200 worker threads and 212 JVM threads; RSS 557 → 621 MB.
