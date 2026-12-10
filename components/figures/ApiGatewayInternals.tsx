'use client';

/**
 * "How it works inside" figures for an API gateway, drawn for Spring Cloud Gateway (WebFlux, Reactor Netty):
 *   <ApiGatewayAnatomy />  - event loops, route lookup, the filter chain on the event loop, Redis, JWKS cache,
 *                            upstream pool and services; numbered steps; measured CPU per feature.
 *   <ApiGatewayTimeline /> - lanes for the client, one event loop, Redis, the service and the identity provider.
 * Numbers from scripts/experiments/api-gateway.
 */

import { Card, Defs, Edge, Frame, Legend, Part, Pill, Step, makeTimeline, useIds } from './parts';

/* --------------------------- anatomy --------------------------- */

function Filter({ x, y, title, sub, cost, kind = '' }: { x: number; y: number; title: string; sub: string; cost: string; kind?: string }) {
  return (
    <Part x={x} y={y} w={100} h={64} title={title} kind={`filter ${kind}`}>
      <text x={x + 14} y={y + 40} className="fx-sub small">{sub}</text>
      <text x={x + 14} y={y + 55} className="fx-mono muted">{cost}</text>
    </Part>
  );
}

const CPU_ROWS: { label: string; segs: { w: number; kind: string; text?: string }[]; rps: string }[] = [
  { label: 'proxy only', segs: [{ w: 113, kind: 'serve', text: '113 µs' }], rps: '18,412 req/s' },
  { label: '+ JWT RS256', segs: [{ w: 113, kind: 'serve' }, { w: 57, kind: 'yours', text: '+57' }], rps: '11,777 req/s' },
  { label: '+ Redis rate limit', segs: [{ w: 113, kind: 'serve' }, { w: 85, kind: 'yours', text: '+85' }, { w: 150, kind: 'parked', text: 'Redis trip: loop free' }], rps: '10,100 req/s' },
  { label: '+ JWT ES256', segs: [{ w: 113, kind: 'serve' }, { w: 833, kind: 'heavy', text: '+833 µs of ECDSA verify in the JDK' }], rps: '2,115 req/s' },
];

export function ApiGatewayAnatomy() {
  const ids = useIds();
  const fx = [392, 504, 616, 728, 840];
  return (
    <Frame title="Inside an API gateway: from request to response" caption="Spring Cloud Gateway 5 · Reactor Netty · measured on 2 cores">
      <svg viewBox="0 0 1320 720" role="img" aria-label="API gateway internals: event loops, route lookup, the filter chain with JWT check, rate limiter and forwarding, Redis, identity provider, services, and measured CPU per feature">
        <Defs ids={ids} />
        <Legend x={384} y={20} ids={ids} items={['thread', 'config', 'heavy', 'req', 'res', 'idle']} />

        {/* zones */}
        <rect x={12} y={40} width={124} height={480} rx={16} className="fx-zone" />
        <text x={26} y={62} className="fx-zone-t">CLIENTS</text>
        <rect x={148} y={40} width={812} height={480} rx={16} className="fx-zone jvm" />
        <text x={162} y={62} className="fx-zone-t">GATEWAY · ONE REPLICA, ONE JVM</text>
        <rect x={384} y={84} width={560} height={300} rx={12} className="fx-zone sub" />
        <text x={930} y={374} textAnchor="end" className="fx-zone-t small">FILTER CHAIN · RUNS ON THE EVENT LOOP</text>
        <rect x={972} y={40} width={336} height={480} rx={16} className="fx-zone" />
        <text x={986} y={62} className="fx-zone-t">NEIGHBORS AND SERVICES</text>

        {/* clients and the gateway's own parts */}
        <Part x={24} y={230} w={100} h={100} title="Client" kind="client">
          <text x={38} y={276} className="fx-sub">mobile app,</text>
          <text x={38} y={293} className="fx-sub">JWT in header</text>
        </Part>
        <Part x={164} y={92} w={200} h={150} title="Event loops" sub="reactor-http-epoll-N" kind="thread" chip="≥ 4 threads">
          {[0, 1, 2, 3].map((i) => (
            <g key={i} className={`fx-lane ${i === 1 ? 'mine' : 'busy'}`}>
              <text x={178} y={160 + i * 14} className="fx-mono lane">loop-{i + 1}</text>
              <rect x={226} y={152 + i * 14} width={124} height={9} rx={3} className="fx-lane-bar" />
            </g>
          ))}
          <text x={178} y={226} className="fx-sub small">one per core, at least 4</text>
        </Part>
        <Part x={164} y={270} w={200} h={110} title="Route lookup" sub="predicates: Path, Host, Method" kind="">
          <text x={178} y={334} className="fx-mono">/v1/orders/** → orders</text>
          <text x={178} y={350} className="fx-mono">/v1/users/**  → users</text>
          <text x={178} y={366} className="fx-mono muted">first match wins</text>
        </Part>

        {/* request side of the chain */}
        <Filter x={fx[0]} y={124} title="JWT check" sub="Spring Security" cost="RS256 41 µs" />
        <Filter x={fx[1]} y={124} title="Rate limit" sub="Redis bucket" cost="1 round trip" />
        <Filter x={fx[2]} y={124} title="Rewrite" sub="StripPrefix" cost="in memory" />
        <Filter x={fx[3]} y={124} title="Resilience" sub="breaker, retry" cost="per route" />
        <Filter x={fx[4]} y={124} title="Forward" sub="Netty client" cost="pooled conn" kind="fwd" />
        {fx.slice(0, 4).map((x) => <Edge key={x} ids={ids} pts={[[x + 100, 156], [x + 110, 156]]} />)}
        {/* response side, right to left */}
        <Filter x={fx[4]} y={250} title="Response" sub="from the service" cost="streamed" />
        <Filter x={fx[3]} y={250} title="Headers" sub="CORS, security" cost="in memory" />
        <Filter x={fx[2]} y={250} title="Metrics" sub="Micrometer" cost="off the path" />
        <Filter x={fx[1]} y={250} title="Write back" sub="to the client" cost="TLS encrypt" />
        {fx.slice(2, 5).map((x) => <Edge key={x} ids={ids} kind="res" pts={[[x, 282], [x - 10, 282]]} />)}
        <text x={398} y={276} className="fx-sub small">in: 5 filters</text>
        <text x={398} y={292} className="fx-sub small">out: 4 filters</text>
        <text x={398} y={308} className="fx-sub small">one event loop</text>

        {/* bottom row inside the gateway */}
        <Part x={164} y={404} w={200} h={100} title="Route config" sub="refreshed without restart" kind="queue">
          <text x={178} y={466} className="fx-mono muted">RefreshRoutesEvent</text>
          <Pill x={178} y={476} text="response-timeout 5s" />
        </Part>
        <Part x={384} y={404} w={270} h={100} title="Upstream connection pool" sub="Reactor Netty client, per service" kind="queue">
          {Array.from({ length: 10 }).map((_, i) => <circle key={i} cx={404 + i * 19} cy={466} r={5.5} className={`fx-dot ${i === 3 ? 'ready' : ''}`} />)}
          <text x={398} y={492} className="fx-sub small">no new TCP or TLS handshake per request</text>
        </Part>
        <Part x={668} y={404} w={276} h={100} title="JWKS key cache" sub="public keys of the identity provider" kind="queue">
          <text x={682} y={466} className="fx-mono muted">kid → RSA public key</text>
          <Pill x={682} y={476} text="issuer-uri" />
        </Part>

        {/* neighbors */}
        <Part x={988} y={72} w={304} h={72} title="Redis" sub="token bucket in a Lua script, shared by replicas" kind="os" />
        <Part x={988} y={160} w={304} h={48} title="Orders" kind="thread">
          <text x={1278} y={190} textAnchor="end" className="fx-sub">Spring Boot on Tomcat</text>
        </Part>
        <Part x={988} y={218} w={304} h={40} title="Users" kind="" />
        <Part x={988} y={268} w={304} h={40} title="Payments" kind="" />
        <Part x={988} y={330} w={304} h={70} title="Identity provider" sub="JWKS endpoint, OAuth 2.0" kind="os" />
        <Part x={988} y={420} w={304} h={84} title="Observability" sub="metrics, traces, access logs" kind="os">
          <text x={1002} y={490} className="fx-sub small">sent in batches, never per request on the loop</text>
        </Part>

        {/* the request path */}
        <Edge ids={ids} pts={[[124, 280], [144, 280], [144, 172], [162, 172]]} />
        <Edge ids={ids} pts={[[264, 242], [264, 268]]} />
        <Edge ids={ids} pts={[[364, 330], [380, 330], [380, 156], [390, 156]]} />
        <Edge ids={ids} pts={[[554, 124], [554, 104], [986, 104]]} label="EVALSHA, async" labelAt={[870, 96]} />
        <Edge ids={ids} pts={[[940, 176], [986, 176]]} />
        <Edge ids={ids} kind="res" pts={[[986, 198], [952, 198], [952, 282], [942, 282]]} />
        <Edge ids={ids} kind="res" pts={[[554, 314], [554, 392], [74, 392], [74, 332]]} />
        <Edge ids={ids} kind="idle" pts={[[944, 454], [966, 454], [966, 365], [986, 365]]} />
        <Step at={[144, 226]} n={1} />
        <Step at={[264, 255]} n={2} />
        <Step at={[380, 240]} n={3} />
        <Step at={[760, 104]} n={4} />
        <Step at={[963, 176]} n={5} />
        <Step at={[952, 240]} n={6} kind="res" />
        <Step at={[300, 392]} n={7} kind="res" />

        {/* measured CPU per feature */}
        <text x={28} y={548} className="fx-zone-t">ONE REQUEST'S CPU ON THE EVENT LOOP, MEASURED · 1 PX = 1 µS</text>
        {CPU_ROWS.map((row, r) => {
          const y = 562 + r * 26;
          let x = 190;
          return (
            <g key={row.label}>
              <text x={180} y={y + 14} textAnchor="end" className="fx-sub">{row.label}</text>
              {row.segs.map((s, i) => {
                const x0 = x;
                x += s.w;
                return (
                  <g key={i}>
                    <rect x={x0} y={y} width={s.w} height={20} rx={3} className={`fx-bar ${s.kind}`} />
                    {s.text && <text x={x0 + s.w / 2} y={y + 14} textAnchor="middle" className="fx-bar-t">{s.text}</text>}
                  </g>
                );
              })}
              <text x={x + 10} y={y + 14} className="fx-mono">{row.rps}</text>
            </g>
          );
        })}
        <text x={190} y={686} className="fx-note">µs per request = 2 gateway cores ÷ measured req/s. While Redis or a service works, the loop serves other requests.</text>
        <text x={190} y={708} className="fx-mono muted">1 TLS + HTTP decode on a loop · 2 match a route · 3 verify JWT with a cached key · 4 take a token from Redis · 5 forward on a pooled connection · 6 reply · 7 write back</text>
      </svg>
    </Frame>
  );
}

/* --------------------------- timeline --------------------------- */

const ROW0 = 56;
const ROW_H = 46;
const ROWS: { name: string; sub: string }[] = [
  { name: 'Client', sub: 'mobile app' },
  { name: 'Event loop', sub: 'reactor-http-epoll-2' },
  { name: 'Redis', sub: 'token bucket (Lua)' },
  { name: 'Orders', sub: 'Tomcat, see its picture' },
  { name: 'Identity provider', sub: 'JWKS endpoint' },
];
const { rowY, barBot, Bar, Hand } = makeTimeline(ROW0, ROW_H);

export function ApiGatewayTimeline() {
  const ids = useIds();
  return (
    <Frame title="Where one request spends its time in the gateway" caption="Spring Cloud Gateway · one event loop · measured · not to scale">
      <svg viewBox="0 0 1320 502" role="img" aria-label="Timeline of one request through an API gateway: the event loop verifies the JWT, asks Redis, forwards to the service, and serves other requests while it waits">
        <Defs ids={ids} />
        <Legend x={384} y={18} ids={ids} items={['work', 'others', 'waiting', 'req', 'res']} />
        {ROWS.map((row, r) => (
          <g key={row.name}>
            <rect x={12} y={rowY(r)} width={1296} height={ROW_H} className={`fx-row ${r % 2 ? 'alt' : ''} ${r === 1 ? 'worker' : ''}`} />
            <text x={26} y={rowY(r) + 21} className="fx-row-t">{row.name}</text>
            <text x={26} y={rowY(r) + 37} className="fx-mono muted">{row.sub}</text>
          </g>
        ))}
        <text x={750} y={46} textAnchor="middle" className="fx-zone-t">ONE GET /v1/orders/42 WITH A JWT</text>

        <Bar ids={ids} r={0} x1={190} x2={220} kind="net" />
        <Bar ids={ids} r={1} x1={220} x2={300} kind="tomcat" label="decode, route" />
        <Bar ids={ids} r={1} x1={300} x2={350} kind="tomcat" label="JWT" dur="RS256 41 µs" />
        <Bar ids={ids} r={1} x1={350} x2={390} kind="tomcat" label="limit" />
        <Bar ids={ids} r={1} x1={390} x2={520} kind="infra" label="other requests" />
        <Bar ids={ids} r={2} x1={392} x2={518} kind="yours" label="EVALSHA" dur="33 µs on loopback" />
        <Bar ids={ids} r={1} x1={520} x2={560} kind="tomcat" label="allow" />
        <Bar ids={ids} r={1} x1={560} x2={610} kind="tomcat" label="forward" />
        <Bar ids={ids} r={1} x1={610} x2={960} kind="infra" label="serves other requests" dur="no thread waits for Orders" />
        <Bar ids={ids} r={3} x1={612} x2={958} kind="yours" label="Orders handles it (see the Tomcat picture)" dur="≈ 4.3 ms" />
        <Bar ids={ids} r={1} x1={960} x2={1020} kind="tomcat" label="filters" />
        <Bar ids={ids} r={1} x1={1020} x2={1070} kind="tomcat" label="write" />
        <Bar ids={ids} r={1} x1={1070} x2={1290} kind="infra" label="other requests" />
        <Bar ids={ids} r={0} x1={1070} x2={1120} kind="net res" label="200" />
        <Bar ids={ids} r={4} x1={190} x2={1290} kind="parked" label="keys fetched at startup and on an unknown kid, never per request" />

        <Hand ids={ids} x={220} from={0} to={1} />
        <Hand ids={ids} x={390} from={1} to={2} />
        <Hand ids={ids} x={518} from={2} to={1} kind="res" />
        <Hand ids={ids} x={610} from={1} to={3} />
        <Hand ids={ids} x={958} from={3} to={1} kind="res" />
        <Hand ids={ids} x={1070} from={1} to={0} kind="res" />
        <Step at={[234, barBot(0) + 12]} n={1} />
        <Step at={[404, barBot(1) + 12]} n={4} />
        <Step at={[624, barBot(1) + 12]} n={5} />
        <Step at={[944, barBot(1) + 12]} n={6} kind="res" />
        <Step at={[1084, barBot(0) + 12]} n={7} kind="res" />

        <Card x={12} y={326} title="The event loop never waits" lines={[
          'While Redis and Orders work, the loop serves other',
          'requests. A few loops can keep thousands of requests',
          'in flight, unlike one thread per request in Tomcat.',
        ]} />
        <Card x={452} y={326} title="So CPU is what you pay for" lines={[
          'Each feature adds CPU on the loop: proxying 113 µs,',
          'RS256 +57 µs, Redis limiter +85 µs, ES256 +833 µs.',
          'At 10,000 req/s, ES256 alone needs about 8 cores.',
        ]} />
        <Card x={892} y={326} title="Never block the loop" lines={[
          'A blocking call (JDBC, a sync HTTP client, a slow log',
          'appender) stalls every request on that loop. Move it',
          'to boundedElastic, or use the Web MVC variant.',
        ]} />
        <text x={12} y={484} className="fx-note">Measured on 2 gateway cores (scripts/experiments/api-gateway). Redis on loopback; across zones a round trip is typically 0.1 to 1 ms. Step numbers match the anatomy.</text>
      </svg>
    </Frame>
  );
}
