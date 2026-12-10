'use client';

/**
 * "Internals" figures: one picture that shows how a component works inside, from request to response.
 * Two styles, shown here for Tomcat:
 *   <TomcatAnatomy />  - a cutaway: kernel, Acceptor, Poller, task queue, worker pool, Catalina containers,
 *                        numbered steps, and a zoom into one worker thread.
 *   <TomcatTimeline /> - lanes per thread: who holds the request, and when, from first byte to response,
 *                        then the idle keep-alive gap and a second request.
 */

import { useEffect, useId, useState, type ReactNode } from 'react';
import { ortho } from '../SystemMap';

type Pt = [number, number];

/* ------------------------------ shared pieces ----------------------------- */

function useIds() {
  const raw = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return { arrow: `fx-a-${raw}`, arrowOk: `fx-ao-${raw}`, arrowMuted: `fx-am-${raw}`, hatch: `fx-h-${raw}` };
}
type Ids = ReturnType<typeof useIds>;

function Defs({ ids }: { ids: Ids }) {
  const marker = (id: string, cls: string) => (
    <marker id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
      <path d="M0 0 L10 5 L0 10 z" className={cls} />
    </marker>
  );
  return (
    <defs>
      {marker(ids.arrow, 'fx-head req')}
      {marker(ids.arrowOk, 'fx-head res')}
      {marker(ids.arrowMuted, 'fx-head')}
      <pattern id={ids.hatch} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="8" height="8" className="fx-hatch-bg" />
        <line x1="0" y1="0" x2="0" y2="8" className="fx-hatch-line" />
      </pattern>
    </defs>
  );
}

/** A setting with its default, e.g. maxThreads 200. */
function Pill({ x, y, text }: { x: number; y: number; text: string }) {
  const w = text.length * 6.9 + 18;
  return (
    <g className="fx-pill">
      <rect x={x} y={y} width={w} height={20} rx={10} />
      <text x={x + w / 2} y={y + 14} textAnchor="middle">{text}</text>
    </g>
  );
}

/** Thread count chip in a box's top-right corner. */
function Chip({ x, y, text }: { x: number; y: number; text: string }) {
  const w = text.length * 6.6 + 16;
  return (
    <g className="fx-chip">
      <rect x={x - w} y={y} width={w} height={19} rx={9.5} />
      <text x={x - w / 2} y={y + 13.5} textAnchor="middle">{text}</text>
    </g>
  );
}

function Part({ x, y, w, h, title, sub, kind = '', chip, children }: {
  x: number; y: number; w: number; h: number; title: string; sub?: string; kind?: string; chip?: string; children?: ReactNode;
}) {
  return (
    <g className={`fx-part ${kind}`}>
      <rect x={x} y={y} width={w} height={h} rx={12} className="fx-box" />
      <text x={x + 14} y={y + 23} className="fx-title">{title}</text>
      {sub && <text x={x + 14} y={y + 40} className="fx-sub">{sub}</text>}
      {chip && <Chip x={x + w - 10} y={y + 9} text={chip} />}
      {children}
    </g>
  );
}

function Step({ at, n, kind = 'req' }: { at: Pt; n: number | string; kind?: string }) {
  return (
    <g className={`fx-step ${kind}`}>
      <circle cx={at[0]} cy={at[1]} r={11} />
      <text x={at[0]} y={at[1] + 4} textAnchor="middle">{n}</text>
    </g>
  );
}

function Edge({ pts, ids, kind = 'req', label, labelAt, arrow = true }: {
  pts: Pt[]; ids: Ids; kind?: 'req' | 'res' | 'idle'; label?: string; labelAt?: Pt; arrow?: boolean;
}) {
  const m = kind === 'req' ? ids.arrow : kind === 'res' ? ids.arrowOk : ids.arrowMuted;
  return (
    <g className={`fx-edge ${kind}`}>
      <path d={ortho(pts)} markerEnd={arrow ? `url(#${m})` : undefined} />
      {label && labelAt && <text x={labelAt[0]} y={labelAt[1]} textAnchor="middle" className="fx-elabel">{label}</text>}
    </g>
  );
}

function Legend({ x, y, ids, items }: { x: number; y: number; ids: Ids; items: ('thread' | 'queue' | 'setting' | 'held' | 'tomcat' | 'yours' | 'req' | 'res' | 'idle')[] }) {
  let cx = x;
  const out: ReactNode[] = [];
  for (const it of items) {
    const g = (sw: ReactNode, label: string, w: number) => {
      out.push(<g key={it} transform={`translate(${cx} ${y})`}>{sw}<text x={w + 7} y={4} className="fx-legend">{label}</text></g>);
      cx += w + 14 + label.length * 6.4;
    };
    if (it === 'thread') g(<rect x={0} y={-8} width={22} height={16} rx={5} className="fx-sw-thread" />, 'thread', 22);
    if (it === 'queue') g(<><rect x={0} y={-6} width={8} height={12} className="fx-slot full" /><rect x={10} y={-6} width={8} height={12} className="fx-slot" /></>, 'queue', 18);
    if (it === 'setting') g(<rect x={0} y={-7} width={24} height={14} rx={7} className="fx-sw-pill" />, 'setting and its default', 24);
    if (it === 'held') g(<rect x={0} y={-7} width={24} height={14} rx={3} fill={`url(#${ids.hatch})`} className="fx-sw-held" />, 'thread held, waiting', 24);
    if (it === 'tomcat') g(<rect x={0} y={-7} width={24} height={14} rx={3} className="fx-bar tomcat" />, 'Tomcat code', 24);
    if (it === 'yours') g(<rect x={0} y={-7} width={24} height={14} rx={3} className="fx-bar yours" />, 'your code', 24);
    if (it === 'req') g(<path d="M0 0 H26" className="fx-sw-line req" />, 'request', 26);
    if (it === 'res') g(<path d="M0 0 H26" className="fx-sw-line res" />, 'response', 26);
    if (it === 'idle') g(<path d="M0 0 H26" className="fx-sw-line idle" />, 'keep-alive', 26);
  }
  return <g>{out}</g>;
}

/** Figure frame with a "full size" button, since these pictures are wider than the text column. */
function Frame({ title, caption, children }: { title: string; caption: string; children: ReactNode }) {
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setFull(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [full]);
  return (
    <figure className={`diagram fx-figure ${full ? 'fx-full' : ''}`}>
      <figcaption className="diagram-title fx-head">
        <span>{title} <span className="sm-caption">{caption}</span></span>
        <button type="button" onClick={() => setFull(!full)} aria-pressed={full}>{full ? 'Close ✕' : 'Full size ⤢'}</button>
      </figcaption>
      <div className="fx-scroll">{children}</div>
    </figure>
  );
}

/* --------------------------- Sample 1: anatomy ---------------------------- */

const LANES: { name: string; state: 'busy' | 'held' | 'idle' | 'mine' }[] = [
  { name: 'exec-1', state: 'busy' },
  { name: 'exec-2', state: 'held' },
  { name: 'exec-3', state: 'busy' },
  { name: 'exec-4', state: 'idle' },
  { name: 'exec-5', state: 'held' },
  { name: 'exec-6', state: 'idle' },
  { name: 'exec-7', state: 'mine' },
];

const SEGMENTS: { w: number; name: string; cls: string; kind: 'tomcat' | 'yours' | 'held' }[] = [
  { w: 130, name: 'Parse request', cls: 'Http11Processor', kind: 'tomcat' },
  { w: 130, name: 'Map URL', cls: 'CoyoteAdapter', kind: 'tomcat' },
  { w: 120, name: 'Valves', cls: '4 containers', kind: 'tomcat' },
  { w: 110, name: 'Filters', cls: 'FilterChain', kind: 'yours' },
  { w: 130, name: 'Controller', cls: 'DispatcherServlet', kind: 'yours' },
  { w: 240, name: 'Wait for database', cls: 'JDBC call · CPU idle', kind: 'held' },
  { w: 110, name: 'To JSON', cls: 'Jackson', kind: 'yours' },
  { w: 136, name: 'Write response', cls: 'NioSocketWrapper', kind: 'tomcat' },
];

export function TomcatAnatomy() {
  const ids = useIds();
  const dots: ReactNode[] = [];
  const ready = new Set([12, 29]);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 9; c++) {
    const i = r * 9 + c;
    dots.push(<circle key={i} cx={460 + c * 18} cy={280 + r * 17} r={6} className={`fx-dot ${ready.has(i) ? 'ready' : ''}`} />);
  }
  let sx = 190;
  return (
    <Frame title="Inside Tomcat: from request to response" caption="Tomcat 11 · NIO connector · Spring Boot defaults">
      <svg viewBox="0 0 1320 700" role="img" aria-label="Tomcat internals: kernel accept queue, Acceptor, Poller, task queue, worker pool, Catalina containers, and one worker thread's work for a request">
        <Defs ids={ids} />
        <Legend x={430} y={20} ids={ids} items={['thread', 'queue', 'setting', 'held', 'req', 'res', 'idle']} />

        {/* zones */}
        <rect x={12} y={40} width={136} height={480} rx={16} className="fx-zone" />
        <text x={26} y={62} className="fx-zone-t">CLIENT</text>
        <rect x={160} y={40} width={228} height={480} rx={16} className="fx-zone os" />
        <text x={174} y={62} className="fx-zone-t">OS KERNEL · LINUX</text>
        <rect x={412} y={40} width={896} height={480} rx={16} className="fx-zone jvm" />
        <text x={426} y={62} className="fx-zone-t">TOMCAT · ONE JVM PROCESS</text>
        <rect x={424} y={72} width={478} height={436} rx={12} className="fx-zone sub" />
        <text x={438} y={92} className="fx-zone-t small">COYOTE · NIO CONNECTOR · PORT 8080</text>
        <rect x={916} y={72} width={380} height={436} rx={12} className="fx-zone sub" />
        <text x={930} y={92} className="fx-zone-t small">CATALINA · RUNS ON THE WORKER THREAD</text>

        {/* zoom from worker exec-7 to the band below */}
        <path d="M700 498 L886 498 L1296 580 L190 580 Z" className="fx-zoom" />

        {/* client and kernel */}
        <Part x={28} y={222} w={104} h={104} title="Client" sub="browser," kind="client">
          <text x={42} y={279} className="fx-sub">Nginx or</text>
          <text x={42} y={296} className="fx-sub">gateway</text>
        </Part>
        <Part x={174} y={106} w={200} h={70} title="Listen socket" sub="bound to :8080" kind="os" />
        <Part x={174} y={222} w={200} h={104} title="Accept queue" sub="handshake done, waiting" kind="os queue">
          {Array.from({ length: 9 }).map((_, i) => <rect key={i} x={190 + i * 19} y={252} width={14} height={16} rx={2} className={`fx-slot ${i < 3 ? 'full' : ''}`} />)}
          <Pill x={188} y={292} text="acceptCount 100" />
        </Part>
        <Part x={174} y={372} w={200} h={104} title="Socket buffers" sub="recv + send, per connection" kind="os">
          <text x={188} y={441} className="fx-mono">recv</text>
          <rect x={226} y={432} width={130} height={10} rx={3} className="fx-buf" />
          <rect x={226} y={432} width={52} height={10} rx={3} className="fx-buf full" />
          <text x={188} y={462} className="fx-mono">send</text>
          <rect x={226} y={453} width={130} height={10} rx={3} className="fx-buf" />
          <rect x={226} y={453} width={88} height={10} rx={3} className="fx-buf full res" />
        </Part>

        {/* connector */}
        <Part x={440} y={106} w={190} h={84} title="Acceptor" sub="loops on accept()" kind="thread" chip="1 thread">
          <Pill x={454} y={160} text="maxConnections 8,192" />
        </Part>
        <Part x={440} y={222} w={190} h={168} title="Poller" sub="Selector → epoll_wait" kind="thread" chip="1 thread">
          {dots}
          <text x={454} y={360} className="fx-sub small">each dot is an open connection</text>
          <Pill x={454} y={366} text="keepAliveTimeout 60 s" />
        </Part>
        <Part x={700} y={222} w={186} h={76} title="Task queue" sub="SocketProcessor jobs" kind="queue">
          {Array.from({ length: 8 }).map((_, i) => <rect key={i} x={714 + i * 20} y={272} width={15} height={14} rx={2} className={`fx-slot ${i < 2 ? 'full' : ''}`} />)}
        </Part>
        <Part x={700} y={322} w={186} h={176} title="Workers" kind="thread" chip="200 threads">
          <text x={714} y={362} className="fx-mono muted">http-nio-8080-exec-N</text>
          {LANES.map((l, i) => {
            const y = 376 + i * 13;
            return (
              <g key={l.name} className={`fx-lane ${l.state}`}>
                <text x={714} y={y + 8} className="fx-mono lane">{l.name}</text>
                <rect x={770} y={y} width={102} height={9} rx={3} className="fx-lane-bar" fill={l.state === 'held' ? `url(#${ids.hatch})` : undefined} />
              </g>
            );
          })}
          <Pill x={714} y={470} text="maxThreads 200" />
        </Part>

        {/* catalina containers */}
        <Part x={930} y={104} w={352} h={394} title="Engine" sub="StandardEngineValve" kind="ctr" />
        <Part x={944} y={148} w={324} h={340} title="Host · localhost" sub="StandardHostValve · error pages" kind="ctr" />
        <Part x={958} y={192} w={296} h={286} title="Context · /  (your app)" sub="StandardContextValve" kind="ctr" />
        <Part x={972} y={236} w={268} h={232} title="Wrapper · dispatcherServlet" sub="StandardWrapperValve" kind="ctr" />
        <Part x={988} y={284} w={236} h={46} title="Filter chain" kind="yours">
          <text x={1210} y={307} textAnchor="end" className="fx-sub">Security, CORS</text>
        </Part>
        <Part x={988} y={346} w={236} h={46} title="DispatcherServlet" kind="yours">
          <text x={1210} y={369} textAnchor="end" className="fx-sub">Spring MVC</text>
        </Part>
        <Part x={988} y={408} w={236} h={46} title="@RestController" kind="yours">
          <text x={1210} y={431} textAnchor="end" className="fx-sub">your method</text>
        </Part>
        <Edge ids={ids} pts={[[1106, 330], [1106, 344]]} />
        <Edge ids={ids} pts={[[1106, 392], [1106, 406]]} />

        {/* the request path */}
        <Edge ids={ids} pts={[[80, 222], [80, 141], [172, 141]]} label="SYN" labelAt={[126, 132]} />
        <Edge ids={ids} pts={[[274, 176], [274, 220]]} label="handshake" labelAt={[330, 202]} />
        <Edge ids={ids} pts={[[374, 274], [400, 274], [400, 148], [438, 148]]} />
        <Edge ids={ids} pts={[[535, 190], [535, 220]]} label="register" labelAt={[586, 209]} />
        <Edge ids={ids} pts={[[630, 257], [698, 257]]} label="readable" labelAt={[664, 248]} />
        <Edge ids={ids} pts={[[793, 298], [793, 320]]} label="take" labelAt={[826, 313]} />
        <Edge ids={ids} pts={[[886, 400], [928, 400]]} />
        <Edge ids={ids} kind="res" pts={[[700, 440], [376, 440]]} label="response bytes" labelAt={[540, 431]} />
        <Edge ids={ids} kind="res" pts={[[174, 440], [80, 440], [80, 328]]} />
        <Edge ids={ids} kind="idle" pts={[[700, 350], [632, 350]]} label="keep-alive" labelAt={[664, 341]} />
        <Step at={[80, 182]} n={1} />
        <Step at={[274, 198]} n={2} />
        <Step at={[400, 211]} n={3} />
        <Step at={[535, 205]} n={4} />
        <Step at={[664, 274]} n={5} />
        <Step at={[793, 309]} n={6} />
        <Step at={[907, 417]} n={7} />
        <Step at={[540, 457]} n={8} kind="res" />
        <Step at={[664, 367]} n={9} kind="idle" />

        {/* one worker thread, zoomed in */}
        <text x={28} y={592} className="fx-zone-t">WORKER THREAD</text>
        <text x={28} y={613} className="fx-title">exec-7</text>
        <text x={28} y={631} className="fx-sub">steps 6 → 8</text>
        {SEGMENTS.map((s) => {
          const x = sx;
          sx += s.w;
          return (
            <g key={s.name} className="fx-seg">
              <rect x={x} y={580} width={s.w} height={36} className={`fx-bar ${s.kind}`} fill={s.kind === 'held' ? `url(#${ids.hatch})` : undefined} />
              <text x={x + s.w / 2} y={603} textAnchor="middle" className="fx-seg-t">{s.name}</text>
              <text x={x + s.w / 2} y={634} textAnchor="middle" className="fx-mono muted">{s.cls}</text>
            </g>
          );
        })}
        <rect x={190} y={580} width={1106} height={36} rx={6} className="fx-seg-frame" />
        <text x={190} y={666} className="fx-note">The worker thread is held from step 6 until the response is written. While it waits for the database it uses no CPU, but it cannot serve anyone else.</text>
        <text x={190} y={688} className="fx-note">After step 8 the thread goes back to the pool. Between requests, a keep-alive connection waits in the Poller and holds no thread (step 9).</text>
      </svg>
    </Frame>
  );
}

/* --------------------------- Sample 2: timeline --------------------------- */

const ROW_H = 46;
const ROW0 = 56;
const ROWS: { name: string; sub: string }[] = [
  { name: 'Client', sub: 'browser or Nginx' },
  { name: 'OS kernel', sub: 'TCP stack' },
  { name: 'Acceptor', sub: 'http-nio-8080-Acceptor' },
  { name: 'Poller', sub: 'http-nio-8080-Poller' },
  { name: 'Worker · Tomcat', sub: 'http-nio-8080-exec-7' },
  { name: 'Worker · your code', sub: 'same thread, exec-7' },
  { name: 'Database', sub: 'PostgreSQL' },
];
const rowY = (r: number) => ROW0 + r * ROW_H;
const barTop = (r: number) => rowY(r) + 8;
const barBot = (r: number) => rowY(r) + 26;

function Bar({ r, x1, x2, kind, label, dur, ids }: { r: number; x1: number; x2: number; kind: string; label?: string; dur?: string; ids: Ids }) {
  return (
    <g className="fx-tl-bar">
      <rect x={x1} y={barTop(r)} width={x2 - x1} height={18} rx={4} className={`fx-bar ${kind}`} fill={kind === 'held' ? `url(#${ids.hatch})` : undefined} />
      {label && <text x={(x1 + x2) / 2} y={barTop(r) + 13} textAnchor="middle" className="fx-bar-t">{label}</text>}
      {dur && <text x={(x1 + x2) / 2} y={rowY(r) + 40} textAnchor="middle" className="fx-mono dur">{dur}</text>}
    </g>
  );
}

/** Vertical hand-off from one lane to another at x. */
function Hand({ x, from, to, ids, kind = 'req' }: { x: number; from: number; to: number; ids: Ids; kind?: 'req' | 'res' | 'idle' }) {
  const down = to > from;
  return <Edge ids={ids} kind={kind} pts={[[x, down ? barBot(from) : barTop(from)], [x, down ? barTop(to) - 2 : barBot(to) + 2]]} />;
}

function Card({ x, title, lines }: { x: number; title: string; lines: string[] }) {
  return (
    <g className="fx-card">
      <rect x={x} y={436} width={416} height={122} rx={14} />
      <text x={x + 18} y={464} className="fx-title">{title}</text>
      {lines.map((l, i) => <text key={i} x={x + 18} y={488 + i * 20} className="fx-card-t">{l}</text>)}
    </g>
  );
}

export function TomcatTimeline() {
  const ids = useIds();
  const zig = (x: number) => {
    let d = `M${x} ${ROW0 - 4}`;
    for (let y = ROW0 - 4, i = 0; y < rowY(7) + 4; y += 12, i++) d += ` L${x + (i % 2 ? -5 : 5)} ${y + 12}`;
    return d;
  };
  return (
    <Frame title="Who holds the request, and when" caption="Spring Boot 4.2 · Tomcat 11 · measured · not to scale">
      <svg viewBox="0 0 1320 600" role="img" aria-label="Timeline of one Tomcat request across the kernel, Acceptor, Poller, worker thread and database, then an idle keep-alive gap and a second request">
        <Defs ids={ids} />
        <Legend x={430} y={18} ids={ids} items={['tomcat', 'yours', 'held', 'req', 'res', 'idle']} />

        {/* lanes */}
        {ROWS.map((row, r) => (
          <g key={row.name}>
            <rect x={12} y={rowY(r)} width={1296} height={ROW_H} className={`fx-row ${r % 2 ? 'alt' : ''} ${r === 4 || r === 5 ? 'worker' : ''}`} />
            <text x={26} y={rowY(r) + 21} className="fx-row-t">{row.name}</text>
            <text x={26} y={rowY(r) + 37} className="fx-mono muted">{row.sub}</text>
          </g>
        ))}
        <text x={600} y={46} textAnchor="middle" className="fx-zone-t">REQUEST 1 · NEW CONNECTION</text>
        <text x={1075} y={46} textAnchor="middle" className="fx-zone-t">IDLE</text>
        <text x={1205} y={46} textAnchor="middle" className="fx-zone-t">REQUEST 2</text>

        {/* request 1 */}
        <Bar ids={ids} r={0} x1={200} x2={250} kind="net" label="send" />
        <Bar ids={ids} r={1} x1={250} x2={330} kind="infra" label="queue" />
        <Bar ids={ids} r={2} x1={330} x2={400} kind="infra" label="accept()" />
        <Bar ids={ids} r={3} x1={400} x2={470} kind="infra" label="readable" />
        <Bar ids={ids} r={4} x1={470} x2={530} kind="tomcat" label="parse" dur="Tomcat + JVM: 58 µs CPU" />
        <Bar ids={ids} r={4} x1={530} x2={590} kind="tomcat" label="valves" />
        <Bar ids={ids} r={5} x1={590} x2={680} kind="yours" label="controller" dur="your code: 35 µs CPU" />
        <Bar ids={ids} r={5} x1={680} x2={840} kind="held" label="waiting for DB" dur="4.0 ms" />
        <Bar ids={ids} r={6} x1={680} x2={840} kind="db" label="SQL query" dur="4.0 ms" />
        <Bar ids={ids} r={5} x1={840} x2={895} kind="yours" label="JSON" />
        <Bar ids={ids} r={4} x1={895} x2={950} kind="tomcat" label="write" />
        <Bar ids={ids} r={4} x1={950} x2={985} kind="tomcat" />
        <Bar ids={ids} r={1} x1={950} x2={1000} kind="infra" label="send" />
        <Bar ids={ids} r={0} x1={1000} x2={1050} kind="net res" label="reply" />
        <Bar ids={ids} r={3} x1={985} x2={1062} kind="parked" label="parked" dur="no thread" />

        <Hand ids={ids} x={250} from={0} to={1} />
        <Hand ids={ids} x={330} from={1} to={2} />
        <Hand ids={ids} x={400} from={2} to={3} />
        <Hand ids={ids} x={470} from={3} to={4} />
        <Hand ids={ids} x={590} from={4} to={5} />
        <Hand ids={ids} x={680} from={5} to={6} />
        <Hand ids={ids} x={840} from={6} to={5} kind="res" />
        <Hand ids={ids} x={895} from={5} to={4} kind="res" />
        <Hand ids={ids} x={950} from={4} to={1} kind="res" />
        <Hand ids={ids} x={1000} from={1} to={0} kind="res" />
        <Hand ids={ids} x={985} from={4} to={3} kind="idle" />
        <Step at={[264, barBot(0) + 10]} n={1} />
        <Step at={[290, barBot(1) + 10]} n={2} />
        <Step at={[344, barBot(1) + 10]} n={3} />
        <Step at={[414, barBot(2) + 10]} n={4} />
        <Step at={[456, barBot(3) + 10]} n={5} />
        <Step at={[484, barBot(3) + 10]} n={6} />
        <Step at={[604, barBot(4) + 10]} n={7} />
        <Step at={[936, barBot(2) + 10]} n={8} kind="res" />
        <Step at={[967, barBot(3) + 14]} n={9} kind="idle" />

        {/* idle gap */}
        <rect x={1062} y={ROW0 - 4} width={26} height={rowY(7) - ROW0 + 8} className="fx-gap" />
        <path d={zig(1062)} className="fx-zig" />
        <path d={zig(1088)} className="fx-zig" />

        <Bar ids={ids} r={3} x1={1088} x2={1110} kind="parked" />
        {/* request 2: same connection, a cache hit, any free worker */}
        <Bar ids={ids} r={3} x1={1110} x2={1140} kind="infra" />
        <Bar ids={ids} r={4} x1={1140} x2={1165} kind="tomcat" />
        <Bar ids={ids} r={5} x1={1165} x2={1230} kind="yours" label="cache hit" />
        <Bar ids={ids} r={4} x1={1230} x2={1255} kind="tomcat" />
        <Bar ids={ids} r={0} x1={1255} x2={1300} kind="net res" />
        <Hand ids={ids} x={1140} from={3} to={4} />
        <Hand ids={ids} x={1165} from={4} to={5} />
        <Hand ids={ids} x={1230} from={5} to={4} kind="res" />
        <Hand ids={ids} x={1255} from={4} to={0} kind="res" />

        {/* how long the worker thread is held */}
        <path d={`M470 ${rowY(7) + 8} v8 H985 v-8`} className="fx-bracket" />
        <text x={727} y={rowY(7) + 34} textAnchor="middle" className="fx-bracket-t">exec-7 held 4.3 ms · on the CPU 0.09 ms</text>
        <path d={`M1140 ${rowY(7) + 8} v8 H1255 v-8`} className="fx-bracket" />
        <text x={1197} y={rowY(7) + 34} textAnchor="middle" className="fx-bracket-t">no DB: 0.02 ms</text>

        <Card x={12} title="The thread waits more than it works" lines={[
          'exec-7 is held for 4.3 ms but is on the CPU for 0.09 ms.',
          'For 98% of that time it only waits for the database,',
          'and a waiting thread still counts against maxThreads.',
        ]} />
        <Card x={452} title="maxThreads sets the ceiling" lines={[
          'With a 40 ms query: 200 ÷ 40.5 ms ≈ 4,940 requests/s.',
          'Measured: 4,910 req/s while the CPU was 73% idle.',
          '1,000 clients just queue: p50 latency 213 ms.',
        ]} />
        <Card x={892} title="Idle connections cost no thread" lines={[
          'Measured with 5,000 idle keep-alive connections:',
          'still 200 workers and 212 JVM threads, +64 MB RSS.',
          'They wait in the Poller until keepAliveTimeout (60 s).',
        ]} />
        <text x={12} y={588} className="fx-note">Step numbers match the anatomy picture. The database call is a 4 ms wait. CPU per request = process CPU ÷ requests, at 50 connections. Request 2 may use any free worker.</text>
      </svg>
    </Frame>
  );
}
