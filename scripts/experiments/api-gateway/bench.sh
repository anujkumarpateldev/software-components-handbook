#!/bin/bash
# Gateway overhead benchmark. wrk runs on CPU 2, gateways on CPUs 0-1, backend + Redis on CPU 3.
# Prints requests/s, average and p99 latency for each path. Run after starting everything (README).
RS=$(cat /tmp/gw/rs.tok); ES=$(cat /tmp/gw/es.tok)
run() {  # name, url, extra wrk args...
  local name=$1 url=$2; shift 2
  local out
  out=$(taskset -c 2 wrk -t1 -c50 -d15s --latency "$@" "$url")
  printf "%-44s %10s req/s   avg %8s   p99 %8s\n" "$name" \
    "$(echo "$out" | awk '/Requests\/sec/ {printf "%d", $2}')" \
    "$(echo "$out" | awk '/Latency/ {print $2; exit}')" \
    "$(echo "$out" | awk '$1=="99%" {print $2}')"
}
# warm up the JVM (JIT) before measuring Spring Cloud Gateway
taskset -c 2 wrk -t1 -c50 -d20s http://127.0.0.1:8200/plain/ >/dev/null
taskset -c 2 wrk -t1 -c50 -d10s -H "Authorization: Bearer $RS" http://127.0.0.1:8200/jwt-rs/ >/dev/null
taskset -c 2 wrk -t1 -c50 -d10s -H "Authorization: Bearer $ES" http://127.0.0.1:8200/jwt-es/ >/dev/null
taskset -c 2 wrk -t1 -c50 -d10s -H "X-Client: a" http://127.0.0.1:8200/rl/ >/dev/null

run "Backend directly (no gateway)"              http://127.0.0.1:9000/
run "Nginx: proxy only"                          http://127.0.0.1:8100/plain/
run "Nginx: + local rate limit (limit_req)"      http://127.0.0.1:8100/rl/
run "Nginx: + external auth call (auth_request)" http://127.0.0.1:8100/auth/
run "Spring Cloud Gateway: proxy only"           http://127.0.0.1:8200/plain/
run "SCG: + JWT RS256 verify"                    http://127.0.0.1:8200/jwt-rs/ -H "Authorization: Bearer $RS"
run "SCG: + JWT ES256 verify"                    http://127.0.0.1:8200/jwt-es/ -H "Authorization: Bearer $ES"
run "SCG: + Redis rate limiter"                  http://127.0.0.1:8200/rl/ -H "X-Client: a"
