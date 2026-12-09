# Experiment: slow clients vs Tomcat threads

Used in the Apache Tomcat topic deep dive.

**Setup (measured 2026-12-09):** embedded Tomcat 11.0.29 on OpenJDK 21, NIO connector with
`maxThreads=10`, Nginx 1.24 with default `proxy_request_buffering on`, all on one machine.
10 slow clients each POST 40 KB to `/upload`, trickling the body at 8 KB/s (5 seconds).
One second later, a fast client sends `GET /fast` and we measure its latency.

| Setup | First fast GET latency |
|---|---|
| Tomcat directly, 10 platform threads | 3,926 ms and 3,914 ms (two runs) |
| Tomcat directly, `useVirtualThreads=true` | 6.8 ms |
| Nginx in front of the 10-thread Tomcat | 1.9 ms and 1.5 ms (two runs) |

## Run it

```bash
mkdir -p lib out
curl -sSfo lib/tomcat-embed-core.jar https://repo1.maven.org/maven2/org/apache/tomcat/embed/tomcat-embed-core/11.0.29/tomcat-embed-core-11.0.29.jar
curl -sSfo lib/tomcat-annotations-api.jar https://repo1.maven.org/maven2/org/apache/tomcat/tomcat-annotations-api/11.0.29/tomcat-annotations-api-11.0.29.jar
javac -cp 'lib/*' -d out SlowClientServer.java

java -cp 'out:lib/*' SlowClientServer 8081 10 false &   # platform threads
java -cp 'out:lib/*' SlowClientServer 8082 10 true &    # virtual threads
nginx -c "$PWD/nginx.conf"                               # listens on 8090, proxies to 8081
                                                         # (adjust the /tmp/exp paths in nginx.conf)

python3 slow_clients.py 8081 10 40000 8000   # direct, platform threads
python3 slow_clients.py 8082 10 40000 8000   # direct, virtual threads
python3 slow_clients.py 8090 10 40000 8000   # through nginx
```
