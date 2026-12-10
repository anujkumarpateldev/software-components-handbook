'use client';

/**
 * "How it works inside" figures for Nginx, in the same two styles as Tomcat:
 *   <NginxAnatomy />  - master, workers with event loops, kernel queues and epoll, shared memory,
 *                       cache, upstream keep-alive pool; numbered steps; a zoom into one loop turn.
 *   <NginxTimeline /> - lanes per connection: one worker thread interleaves them, and nothing waits
 *                       except CPU-heavy work. Numbers from scripts/experiments/nginx-benchmarks.
 */

import type { ReactNode } from 'react';
import { Card, Defs, Edge, Frame, Legend, Part, Pill, Step, makeTimeline, useIds } from './parts';

/* --------------------------- anatomy --------------------------- */

const LOOP_TURN: { w: number; name: string; sub: string; kind: string }[] = [
  { w: 150, name: 'epoll_wait()', sub: 'asleep until ready', kind: 'sleep' },
  { w: 150, name: 'conn 17: static file', sub: '11 µs · sendfile', kind: 'serve' },
  { w: 160, name: 'conn 42: proxied reply', sub: '33 µs per request', kind: 'serve' },
  { w: 300, name: 'conn 8: new TLS handshake', sub: '300 µs · everyone else waits', kind: 'heavy' },
  { w: 160, name: 'conn 91: half a header', sub: 'EAGAIN, try later', kind: 'serve' },
  { w: 96, name: 'timers', sub: 'close idle', kind: 'serve' },
  { w: 90, name: 'epoll_wait()', sub: 'sleep again', kind: 'sleep' },
];

function Dots({ x, y, cols, rows, ready }: { x: number; y: number; cols: number; rows: number; ready: number[] }) {
  const out: ReactNode[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = r * cols + c;
    out.push(<circle key={i} cx={x + c * 19} cy={y + r * 16} r={5.5} className={`fx-dot ${ready.includes(i) ? 'ready' : ''}`} />);
  }
  return <>{out}</>;
}

function Station({ x, y, w, text }: { x: number; y: number; w: number; text: string }) {
  return (
    <g className="fx-station">
      <rect x={x} y={y} width={w} height={24} rx={12} />
      <text x={x + w / 2} y={y + 16} textAnchor="middle">{text}</text>
    </g>
  );
}

export function NginxAnatomy() {
  const ids = useIds();
  let sx = 190;
  return (
    <Frame title="Inside Nginx: from request to response" caption="event loop per worker · Linux epoll · proxying to Tomcat">
      <svg viewBox="0 0 1320 734" role="img" aria-label="Nginx internals: kernel accept queues and epoll, master and worker processes, the event loop, shared memory, cache, upstream keep-alive pool, and one turn of a worker's loop">
        <Defs ids={ids} />
        <Legend x={384} y={20} ids={ids} items={['thread', 'queue', 'config', 'heavy', 'req', 'res', 'idle']} />

        {/* zones */}
        <rect x={12} y={40} width={124} height={480} rx={16} className="fx-zone" />
        <text x={26} y={62} className="fx-zone-t">CLIENTS</text>
        <rect x={148} y={40} width={224} height={480} rx={16} className="fx-zone os" />
        <text x={162} y={62} className="fx-zone-t">OS KERNEL · LINUX</text>
        <rect x={384} y={40} width={560} height={480} rx={16} className="fx-zone jvm" />
        <text x={398} y={62} className="fx-zone-t">NGINX · ONE PROCESS PER WORKER</text>
        <rect x={956} y={40} width={352} height={480} rx={16} className="fx-zone" />
        <text x={970} y={62} className="fx-zone-t">BEHIND NGINX</text>

        <path d="M400 422 L700 422 L1296 566 L190 566 Z" className="fx-zoom" />

        {/* clients and kernel */}
        <Part x={24} y={230} w={100} h={100} title="Clients" kind="client">
          <text x={38} y={276} className="fx-sub">10,000 open</text>
          <text x={38} y={293} className="fx-sub">connections</text>
        </Part>
        <Part x={162} y={92} w={196} h={120} title="Listen :443" sub="one accept queue per worker" kind="os queue">
          <text x={176} y={157} className="fx-mono muted">w1</text>
          <text x={176} y={177} className="fx-mono muted">w2</text>
          {Array.from({ length: 8 }).map((_, i) => <rect key={`a${i}`} x={200 + i * 18} y={147} width={13} height={13} rx={2} className={`fx-slot ${i < 2 ? 'full' : ''}`} />)}
          {Array.from({ length: 8 }).map((_, i) => <rect key={`b${i}`} x={200 + i * 18} y={167} width={13} height={13} rx={2} className={`fx-slot ${i < 1 ? 'full' : ''}`} />)}
          <Pill x={176} y={186} text="listen 443 reuseport" />
        </Part>
        <Part x={162} y={236} w={196} h={124} title="epoll · per worker" sub="ready list, no polling" kind="os">
          <text x={176} y={292} className="fx-mono">conn 17    readable</text>
          <text x={176} y={308} className="fx-mono">conn 42    readable</text>
          <text x={176} y={324} className="fx-mono">upstream 5 readable</text>
          <Pill x={176} y={334} text="keepalive_timeout 75s" />
        </Part>
        <Part x={162} y={384} w={196} h={84} title="Page cache" sub="file pages already in RAM" kind="os">
          {Array.from({ length: 9 }).map((_, i) => <rect key={i} x={176 + i * 19} y={442} width={15} height={14} rx={2} className={`fx-buf ${i % 3 !== 2 ? 'full res' : ''}`} />)}
        </Part>

        {/* nginx processes */}
        <Part x={400} y={72} w={528} h={84} title="Master process" sub="reads nginx.conf, binds ports, starts and reloads workers. Serves no requests." kind="ctr" chip="runs as root">
          <Pill x={414} y={126} text="worker_processes auto" />
          <text x={590} y={140} className="fx-sub small">default 1 · auto = one per core · reload: SIGHUP</text>
        </Part>
        <Part x={400} y={172} w={300} h={250} title="Worker 1" sub="event loop, never waits" kind="thread" chip="1 thread">
          <Station x={414} y={224} w={96} text="epoll_wait()" />
          <Station x={524} y={224} w={92} text="handle ready" />
          <Station x={630} y={224} w={58} text="timers" />
          <Edge ids={ids} pts={[[510, 236], [522, 236]]} />
          <Edge ids={ids} pts={[[616, 236], [628, 236]]} />
          <Edge ids={ids} kind="idle" pts={[[659, 248], [659, 262], [462, 262], [462, 250]]} />
          <text x={414} y={288} className="fx-sub">per request:</text>
          <text x={414} y={304} className="fx-mono">rewrite → access → find location</text>
          <text x={414} y={320} className="fx-mono">content (static or proxy) → filters</text>
          <Dots x={420} y={342} cols={14} rows={3} ready={[3, 17, 30]} />
          <Pill x={414} y={392} text="worker_connections 512" />
          <text x={686} y={406} textAnchor="end" className="fx-sub small">dot = connection</text>
        </Part>
        <Part x={712} y={172} w={216} h={92} title="Worker 2" sub="same loop, other connections" kind="thread" chip="1 thread">
          <Dots x={728} y={244} cols={10} rows={1} ready={[6]} />
        </Part>
        <Part x={712} y={320} w={216} h={102} title="Shared memory" sub="all workers, short spinlocks" kind="queue">
          <text x={726} y={376} className="fx-mono">ssl_session_cache</text>
          <text x={726} y={392} className="fx-mono">proxy_cache keys</text>
          <text x={726} y={408} className="fx-mono">limit_req counters</text>
        </Part>

        {/* behind nginx */}
        <Part x={972} y={72} w={320} h={120} title="Cache on disk" sub="proxy_cache files, keys in shared memory" kind="os">
          <text x={986} y={136} className="fx-mono muted">cache loader + cache manager processes</text>
          <Pill x={986} y={160} text="proxy_cache_valid 200 10m" />
        </Part>
        <Part x={972} y={236} w={320} h={110} title="Upstream pool · orders" sub="round robin, max_fails health checks" kind="queue">
          <text x={986} y={300} className="fx-mono muted">idle conns</text>
          {Array.from({ length: 8 }).map((_, i) => <circle key={i} cx={1072 + i * 19} cy={296} r={5.5} className={`fx-dot ${i === 2 ? 'ready' : ''}`} />)}
          <Pill x={986} y={314} text="keepalive 32 · off by default" />
        </Part>
        {[0, 1, 2].map((i) => (
          <Part key={i} x={972 + i * 110} y={372} w={100} h={60} title={`Tomcat ${i + 1}`} sub=":8080" kind={i === 1 ? 'thread' : ''} />
        ))}
        <text x={1132} y={458} textAnchor="middle" className="fx-sub small">inside each one: the Tomcat picture</text>

        {/* the request path */}
        <Edge ids={ids} pts={[[74, 230], [74, 146], [160, 146]]} label="SYN" labelAt={[118, 137]} />
        <Edge ids={ids} pts={[[358, 160], [380, 160], [380, 200], [398, 200]]} />
        <Edge ids={ids} pts={[[358, 272], [398, 272]]} />
        <Edge ids={ids} pts={[[700, 282], [970, 282]]} label="cache miss → proxy_pass" labelAt={[845, 276]} />
        <Edge ids={ids} pts={[[1132, 346], [1132, 370]]} />
        <Edge ids={ids} kind="idle" arrow={false} pts={[[1022, 346], [1022, 372]]} />
        <Edge ids={ids} kind="idle" arrow={false} pts={[[1242, 346], [1242, 372]]} />
        <Edge ids={ids} kind="res" pts={[[970, 304], [702, 304]]} />
        <Edge ids={ids} kind="res" pts={[[400, 400], [380, 400], [380, 492], [74, 492], [74, 332]]} label="write() · sendfile()" labelAt={[272, 484]} />
        <Edge ids={ids} kind="res" arrow={false} pts={[[300, 468], [300, 492]]} />
        <Edge ids={ids} kind="idle" pts={[[400, 340], [360, 340]]} />
        <Step at={[74, 190]} n={1} />
        <Step at={[380, 180]} n={2} />
        <Step at={[379, 290]} n={3} />
        <Step at={[735, 282]} n={4} />
        <Step at={[1110, 358]} n={5} />
        <Step at={[905, 304]} n={6} kind="res" />
        <Step at={[190, 492]} n={7} kind="res" />
        <Step at={[380, 340]} n={8} kind="idle" />

        {/* one turn of the loop */}
        <text x={28} y={578} className="fx-zone-t">WORKER 1</text>
        <text x={28} y={599} className="fx-title">one loop turn</text>
        <text x={28} y={617} className="fx-sub">a few hundred µs</text>
        {LOOP_TURN.map((s, i) => {
          const x = sx;
          sx += s.w;
          return (
            <g key={i} className="fx-seg">
              <rect x={x} y={566} width={s.w} height={36} className={`fx-bar ${s.kind}`} />
              <text x={x + s.w / 2} y={589} textAnchor="middle" className="fx-seg-t">{s.name}</text>
              <text x={x + s.w / 2} y={620} textAnchor="middle" className="fx-mono muted">{s.sub}</text>
            </g>
          );
        })}
        <rect x={190} y={566} width={1106} height={36} rx={6} className="fx-seg-frame" />
        <text x={190} y={650} className="fx-note">Nothing in the loop waits: a socket that is not ready goes back to epoll. Only CPU-heavy work (a TLS handshake) or a blocking</text>
        <text x={190} y={670} className="fx-note">call (a disk read that misses the page cache) makes the other connections of that worker wait. Measured µs: one 2.1 GHz core.</text>
        <text x={190} y={700} className="fx-mono muted">1 TCP handshake in the kernel · 2 accept() into one worker · 3 epoll: bytes arrived, read + TLS + parse · 4 cache miss, proxy_pass</text>
        <text x={190} y={718} className="fx-mono muted">5 reuse an idle upstream connection · 6 Tomcat replies · 7 filters, then write() or sendfile() · 8 keep-alive: back to epoll, 0.8 KB</text>
      </svg>
    </Frame>
  );
}

/* --------------------------- timeline --------------------------- */

const ROW0 = 56;
const ROW_H = 46;
const ROWS: { name: string; sub: string }[] = [
  { name: 'Worker 1', sub: 'one thread, one core' },
  { name: 'Conn A', sub: 'keep-alive, GET /logo.png' },
  { name: 'Conn B', sub: 'POST /orders → Tomcat' },
  { name: 'Tomcat 2', sub: 'pooled upstream conn' },
  { name: 'Conn C', sub: 'new visitor, TLS 1.3' },
  { name: 'Conn D', sub: 'idle keep-alive, ×9,996' },
];
const { rowY, barBot, Bar, Hand } = makeTimeline(ROW0, ROW_H);

export function NginxTimeline() {
  const ids = useIds();
  const guides = [210, 250, 300, 340, 640, 680, 720, 930, 980];
  return (
    <Frame title="One worker, many connections" caption="Nginx 1.24 · one worker on one core · measured · not to scale">
      <svg viewBox="0 0 1320 548" role="img" aria-label="Timeline of one Nginx worker serving four connections: it never waits for Tomcat, but a TLS handshake makes another connection wait">
        <Defs ids={ids} />
        <Legend x={384} y={18} ids={ids} items={['work', 'heavy', 'sleep', 'waiting', 'queued', 'req', 'res']} />
        {ROWS.map((row, r) => (
          <g key={row.name}>
            <rect x={12} y={rowY(r)} width={1296} height={ROW_H} className={`fx-row ${r % 2 ? 'alt' : ''} ${r === 0 ? 'worker' : ''}`} />
            <text x={26} y={rowY(r) + 21} className="fx-row-t">{row.name}</text>
            <text x={26} y={rowY(r) + 37} className="fx-mono muted">{row.sub}</text>
          </g>
        ))}
        {guides.map((x) => <line key={x} x1={x} y1={rowY(0) + 26} x2={x} y2={rowY(6)} className="fx-guide" />)}
        <text x={750} y={46} textAnchor="middle" className="fx-zone-t">ABOUT ONE MILLISECOND OF ONE WORKER</text>

        {/* worker 1: whose work, when */}
        <Bar ids={ids} r={0} x1={210} x2={250} kind="tomcat" label="A" />
        <Bar ids={ids} r={0} x1={250} x2={300} kind="tomcat" label="B" />
        <Bar ids={ids} r={0} x1={300} x2={340} kind="sleep" />
        <Bar ids={ids} r={0} x1={340} x2={640} kind="heavy" label="C · TLS handshake" />
        <Bar ids={ids} r={0} x1={640} x2={680} kind="tomcat" label="A" />
        <Bar ids={ids} r={0} x1={680} x2={720} kind="tomcat" label="C" />
        <Bar ids={ids} r={0} x1={720} x2={930} kind="sleep" label="epoll_wait · 0% CPU" />
        <Bar ids={ids} r={0} x1={930} x2={980} kind="tomcat" label="B" />
        <Bar ids={ids} r={0} x1={980} x2={1290} kind="sleep" label="epoll_wait" />

        {/* conn A: two keep-alive requests, the second waits behind C's handshake */}
        <Bar ids={ids} r={1} x1={210} x2={250} kind="tomcat" dur="11 µs" />
        <Bar ids={ids} r={1} x1={250} x2={400} kind="parked" label="keep-alive" />
        <Bar ids={ids} r={1} x1={400} x2={640} kind="held" label="ready, but worker busy" dur="waits behind C's handshake" />
        <Bar ids={ids} r={1} x1={640} x2={680} kind="tomcat" dur="11 µs" />
        <Bar ids={ids} r={1} x1={680} x2={1290} kind="parked" label="keep-alive" />

        {/* conn B: proxied; waiting for Tomcat costs no thread */}
        <Bar ids={ids} r={2} x1={250} x2={300} kind="tomcat" />
        <Bar ids={ids} r={2} x1={300} x2={930} kind="parked" label="waiting for Tomcat · no CPU, no thread" dur="≈ 4.3 ms" />
        <Bar ids={ids} r={2} x1={930} x2={980} kind="tomcat" />
        <Bar ids={ids} r={2} x1={980} x2={1290} kind="parked" label="keep-alive" dur="33 µs of worker CPU in total" />
        <Bar ids={ids} r={3} x1={312} x2={918} kind="yours" label="Tomcat handles it (see the Tomcat picture)" />
        <Hand ids={ids} x={300} from={2} to={3} />
        <Hand ids={ids} x={925} from={3} to={2} kind="res" />
        <Step at={[316, barBot(2) + 12]} n={4} />
        <Step at={[909, barBot(2) + 12]} n={6} kind="res" />

        {/* conn C: a new TLS connection */}
        <Bar ids={ids} r={4} x1={300} x2={340} kind="parked" />
        <Bar ids={ids} r={4} x1={340} x2={640} kind="heavy" label="X25519 + ECDSA sign" dur="300 µs of worker CPU" />
        <Bar ids={ids} r={4} x1={640} x2={680} kind="parked" />
        <Bar ids={ids} r={4} x1={680} x2={720} kind="tomcat" />
        <Bar ids={ids} r={4} x1={720} x2={1290} kind="parked" label="keep-alive" />

        {/* conn D and thousands like it */}
        <Bar ids={ids} r={5} x1={210} x2={1290} kind="parked" label="idle: 0.8 KB of memory, no CPU, no thread" />

        <Card x={12} y={372} title="One thread, no waiting" lines={[
          'While B waits 4.3 ms for Tomcat, the worker serves A',
          'and C. A waiting connection costs a 0.8 KB struct and',
          'an entry in epoll, not a thread or a process.',
        ]} />
        <Card x={452} y={372} title="CPU-heavy work makes others wait" lines={[
          "C's TLS handshake holds the worker for 300 µs, so A's",
          'request waits. One core: 93,000 keep-alive requests/s,',
          'but only 3,300 new TLS connections/s (ECDSA).',
        ]} />
        <Card x={892} y={372} title="Never block the loop" lines={[
          'A disk read that misses the page cache stops every',
          'connection on that worker. aio threads sends such',
          'reads to a thread pool; keep logs off slow disks.',
        ]} />
        <text x={12} y={530} className="fx-note">Measured with one Nginx 1.24 worker pinned to one 2.1 GHz core (scripts/experiments/nginx-benchmarks). Tomcat time from the Tomcat timeline. Step numbers match the anatomy.</text>
      </svg>
    </Frame>
  );
}
