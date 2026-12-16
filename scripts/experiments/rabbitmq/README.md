# RabbitMQ: measured numbers behind the topic

These numbers feed the RabbitMQ topic's CostBars, the anatomy and timeline figures, and the deep dives.

## Setup

- RabbitMQ 3.12.1 (Ubuntu package) on Erlang/OTP 25.3, started fresh for every test by `bench.py` in `/tmp/rmq-bench`.
  The current release is 4.4.2. We could only install 3.12 here, so treat these numbers as the shape of the trade-offs, not as 4.x figures.
- Intel Xeon @ 2.10 GHz, 4 vCPUs. The broker runs on CPUs 0-1 (`taskset`); PerfTest and the Java client run on CPUs 2-3.
  The 3-node cluster runs all three nodes on the same two cores and talks over loopback.
- Load generator: RabbitMQ PerfTest 2.22.1. Messages are 1 KB, with 1 producer and 1 consumer unless a test says otherwise.
- Java client bench: `amqp-client` 5.37.1 (the version Spring Boot 4.2.0 manages) on Java 21, using 1 KB persistent messages on a durable classic queue.

## Run

```sh
cd java && mvn -q package && cd ..   # builds ClientBench and bundles PerfTest
python3 bench.py                      # all tests: throughput latency cluster backlog alarm
python3 bench.py cluster              # one test

# Java client patterns, against a node on localhost:5672
taskset -c 2,3 java -jar java/target/rabbitmq-java-bench-1.0.jar localhost 8
```

## Results (`results.txt`, `java-results.txt`)

| Test | Result |
|---|---|
| Classic, transient, auto-ack, max rate | 49,066 msg/s |
| Classic, transient, confirms + manual ack | 30,980 msg/s |
| Classic durable, persistent, confirms + manual ack | 18,071 msg/s |
| Quorum queue, 1 replica, confirms + manual ack | 23,465 msg/s |
| Stream, confirms | 33,268 msg/s |
| Persistent with prefetch 1, producer at full speed | 19,695 sent/s but only 984 received/s; median wait 11 s |
| Steady 1,000 msg/s, classic transient / durable / quorum (1 node) | p50 0.37 / 0.33 / 0.62 ms |
| 3 nodes: classic on one node vs quorum with 3 replicas, max rate | 18,947 vs 13,973 msg/s |
| 3 nodes, steady 1,000 msg/s: classic vs quorum | p50 0.38 vs 1.48 ms, p99 6.1 vs 20.1 ms |
| 1M persistent messages, classic queue | node memory 157 → 222 MB, queue process 2.9 MB, 1.18 GB on disk, drained at 37,807/s |
| 1M persistent messages, quorum queue | node memory 241 → 1,316 MB, 1.28 GB on disk, drained at 52,912/s |
| Disk alarm while publishing 5,000 msg/s | publishing stopped for the 10 s of the alarm and was back to 5,000/s within 1 s |

| Java client case (one thread) | msg/s |
|---|---|
| Publish, no confirms | 31,378 |
| Publish, waitForConfirms after every message | 1,391 |
| Publish, waitForConfirms after each batch of 100 | 15,081 |
| Publish, async confirms, 1,000 in flight | 20,337 |
| New connection + channel per message | 192 |
| Consume, manual ack, prefetch 1 / 10 / 100 / 1000 | 6,301 / 18,166 / 24,936 / 27,143 |
| Consume, auto-ack | 41,203 |

Notes:

- At maximum rate the broker is saturated, so the latencies in those rows are queueing delay. Use the steady-rate rows for latency.
- PerfTest prints no per-second lines while its producer is blocked, which explains the gap from 11 s to 21 s in the alarm output.
- Every result comes from one VM and one run. Treat them as orders of magnitude.
