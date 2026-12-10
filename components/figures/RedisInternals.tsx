'use client';

/**
 * "How it works inside" figures for Redis:
 *   <RedisAnatomy />  - kernel epoll and socket buffers, the main thread's event loop, the keyspace,
 *                       I/O threads, bio threads, the fork child, AOF/RDB files and replicas; steps; a loop turn.
 *   <RedisTimeline /> - lanes for clients, the main thread, a bio thread, the fork child and a replica:
 *                       one command at a time, a slow command stops everyone, persistence runs beside it.
 * Numbers from scripts/experiments/redis (Redis 7.0.15, one 2.1 GHz core).
 */

import { Card, Defs, Edge, Frame, Legend, Part, Pill, Step, makeTimeline, useIds } from './parts';

function Station({ x, y, w, text }: { x: number; y: number; w: number; text: string }) {
  return (
    <g className="fx-station">
      <rect x={x} y={y} width={w} height={24} rx={12} />
      <text x={x + w / 2} y={y + 16} textAnchor="middle">{text}</text>
    </g>
  );
}

const LOOP_TURN: { w: number; name: string; sub: string; kind: string }[] = [
  { w: 120, name: 'epoll_wait()', sub: 'asleep', kind: 'sleep' },
  { w: 110, name: 'GET user:42', sub: '≈ 6 µs', kind: 'serve' },
  { w: 110, name: 'SET cart:7', sub: '≈ 6 µs + AOF buffer', kind: 'serve' },
  { w: 360, name: 'KEYS * over 1M keys', sub: '332 ms: every other client waits', kind: 'heavy' },
  { w: 150, name: 'fork() for BGSAVE', sub: '11.6 ms for 904 MB', kind: 'heavy' },
  { w: 130, name: 'beforeSleep', sub: 'AOF write, expire', kind: 'serve' },
  { w: 126, name: 'epoll_wait()', sub: 'asleep', kind: 'sleep' },
];

export function RedisAnatomy() {
  const ids = useIds();
  let sx = 190;
  return (
    <Frame title="Inside Redis: from command to reply" caption="one process · one main thread · Linux epoll · measured on one core">
      <svg viewBox="0 0 1320 734" role="img" aria-label="Redis internals: epoll and socket buffers in the kernel, the main thread's event loop, the keyspace, I/O threads, background threads, the fork child, AOF and RDB files, replicas, and one turn of the main loop">
        <Defs ids={ids} />
        <Legend x={384} y={20} ids={ids} items={['thread', 'config', 'heavy', 'req', 'res', 'idle']} />

        {/* zones */}
        <rect x={12} y={40} width={124} height={480} rx={16} className="fx-zone" />
        <text x={26} y={62} className="fx-zone-t">CLIENTS</text>
        <rect x={148} y={40} width={224} height={480} rx={16} className="fx-zone os" />
        <text x={162} y={62} className="fx-zone-t">OS KERNEL · LINUX</text>
        <rect x={384} y={40} width={560} height={480} rx={16} className="fx-zone jvm" />
        <text x={398} y={62} className="fx-zone-t">REDIS · ONE PROCESS</text>
        <rect x={956} y={40} width={352} height={480} rx={16} className="fx-zone" />
        <text x={970} y={62} className="fx-zone-t">DISK AND REPLICAS</text>

        {/* clients and kernel */}
        <Part x={24} y={230} w={100} h={100} title="App servers" kind="client">
          <text x={38} y={276} className="fx-sub">Lettuce, Jedis,</text>
          <text x={38} y={293} className="fx-sub">pooled conns</text>
        </Part>
        <Part x={162} y={92} w={196} h={130} title="epoll · ready list" sub="one per Redis process" kind="os">
          <text x={176} y={152} className="fx-mono">client 17  readable</text>
          <text x={176} y={168} className="fx-mono">client 42  readable</text>
          <text x={176} y={184} className="fx-mono">replica 1  writable</text>
          <Pill x={176} y={194} text="tcp-backlog 511" />
        </Part>
        <Part x={162} y={246} w={196} h={110} title="Socket buffers" sub="query in, reply out" kind="os">
          <text x={176} y={309} className="fx-mono">recv</text>
          <rect x={214} y={300} width={130} height={10} rx={3} className="fx-buf" />
          <rect x={214} y={300} width={40} height={10} rx={3} className="fx-buf full" />
          <text x={176} y={331} className="fx-mono">send</text>
          <rect x={214} y={322} width={130} height={10} rx={3} className="fx-buf" />
          <rect x={214} y={322} width={70} height={10} rx={3} className="fx-buf full res" />
        </Part>
        <Part x={162} y={380} w={196} h={100} title="Page cache → disk" sub="write() is cheap, fsync() waits" kind="os">
          {Array.from({ length: 9 }).map((_, i) => <rect key={i} x={176 + i * 19} y={448} width={15} height={14} rx={2} className={`fx-buf ${i % 4 !== 3 ? 'full res' : ''}`} />)}
        </Part>

        {/* the redis process */}
        <Part x={400} y={92} w={300} h={176} title="Main thread" sub="runs every command, one at a time" kind="thread" chip="1 thread">
          <Station x={414} y={146} w={92} text="epoll_wait()" />
          <Station x={518} y={146} w={92} text="read, parse" />
          <Station x={622} y={146} w={66} text="execute" />
          <Station x={600} y={186} w={88} text="replies" />
          <Station x={486} y={186} w={100} text="beforeSleep" />
          <Edge ids={ids} pts={[[506, 158], [516, 158]]} />
          <Edge ids={ids} pts={[[610, 158], [620, 158]]} />
          <Edge ids={ids} pts={[[655, 170], [655, 184]]} />
          <Edge ids={ids} pts={[[600, 198], [588, 198]]} />
          <Edge ids={ids} kind="idle" pts={[[486, 198], [460, 198], [460, 172]]} />
          <text x={414} y={234} className="fx-mono muted">beforeSleep: flush the AOF buffer,</text>
          <text x={414} y={250} className="fx-mono muted">expire keys, send pending replies</text>
        </Part>
        <Part x={400} y={284} w={300} h={138} title="Keyspace" sub="one hash table, rehashed step by step" kind="ctr">
          {Array.from({ length: 12 }).map((_, i) => <rect key={i} x={414 + i * 22} y={334} width={18} height={12} rx={2} className={`fx-slot ${[1, 4, 5, 9].includes(i) ? 'full' : ''}`} />)}
          <text x={414} y={366} className="fx-mono">string → SDS · hash → listpack or table</text>
          <text x={414} y={382} className="fx-mono">zset → skiplist · list → quicklist</text>
          <Pill x={414} y={392} text="maxmemory-policy noeviction" />
        </Part>
        <Part x={712} y={92} w={216} h={96} title="I/O threads" sub="read, parse, write replies" kind="thread" chip="optional">
          {[0, 1].map((i) => (
            <g key={i} className="fx-lane busy">
              <text x={726} y={152 + i * 13} className="fx-mono lane">io-{i + 1}</text>
              <rect x={768} y={144 + i * 13} width={146} height={9} rx={3} className="fx-lane-bar" />
            </g>
          ))}
          <Pill x={812} y={162} text="io-threads 1" />
        </Part>
        <Part x={712} y={204} w={216} h={92} title="bio threads" sub="never touch the keyspace" kind="thread" chip="3 threads">
          <text x={726} y={264} className="fx-mono">fsync the AOF, free big</text>
          <text x={726} y={280} className="fx-mono">values (UNLINK), close files</text>
        </Part>
        <Part x={712} y={312} w={216} h={110} title="Fork child" sub="BGSAVE and AOF rewrite" kind="thread" chip="process">
          <text x={726} y={370} className="fx-mono">same pages, copy-on-write</text>
          <text x={726} y={390} className="fx-mono muted">save 3600 1 300 100 60 10000</text>
          <text x={726} y={408} className="fx-sub small">default snapshot rules</text>
        </Part>

        {/* disk and replicas */}
        <Part x={972} y={92} w={320} h={96} title="AOF · appendonly.aof" sub="every write appended; off by default" kind="os">
          <Pill x={986} y={158} text="appendfsync everysec" />
        </Part>
        <Part x={972} y={204} w={320} h={76} title="RDB · dump.rdb" sub="compact snapshot for restarts and backups" kind="os" />
        <Part x={972} y={296} w={320} h={126} title="Replicas" sub="asynchronous copy of every write" kind="">
          <Part x={988} y={346} w={140} h={40} title="replica 1" kind="os" />
          <Part x={1140} y={346} w={136} h={40} title="replica 2" kind="os" />
          <Pill x={986} y={396} text="repl-backlog-size 1mb" />
        </Part>
        <text x={1132} y={452} textAnchor="middle" className="fx-sub small">failover is decided by Sentinel or Cluster</text>

        {/* the command path */}
        <Edge ids={ids} pts={[[74, 230], [74, 157], [160, 157]]} label="GET" labelAt={[118, 148]} />
        <Edge ids={ids} pts={[[358, 157], [398, 157]]} />
        <Edge ids={ids} pts={[[550, 268], [550, 282]]} />
        <Edge ids={ids} kind="res" pts={[[400, 240], [380, 240], [380, 320], [360, 320]]} />
        <Edge ids={ids} kind="res" pts={[[162, 320], [126, 320]]} />
        <Edge ids={ids} pts={[[700, 250], [710, 250]]} />
        <Edge ids={ids} pts={[[928, 220], [962, 220], [962, 140], [970, 140]]} />
        <Edge ids={ids} pts={[[650, 92], [650, 76], [1300, 76], [1300, 366], [1278, 366]]} label="replication stream" labelAt={[1180, 70]} />
        <Edge ids={ids} kind="idle" pts={[[700, 366], [710, 366]]} />
        <Edge ids={ids} kind="idle" pts={[[928, 360], [944, 360], [944, 258], [970, 258]]} />
        <Step at={[74, 194]} n={1} />
        <Step at={[379, 157]} n={2} />
        <Step at={[550, 275]} n={3} />
        <Step at={[380, 280]} n={4} kind="res" />
        <Step at={[962, 180]} n={5} />
        <Step at={[1300, 220]} n={6} />
        <Step at={[944, 310]} n={7} kind="idle" />

        {/* one turn of the main loop */}
        <text x={28} y={566} className="fx-zone-t">MAIN THREAD</text>
        <text x={28} y={587} className="fx-title">one loop turn</text>
        <text x={28} y={605} className="fx-sub">not to scale</text>
        {LOOP_TURN.map((s, i) => {
          const x = sx;
          sx += s.w;
          return (
            <g key={i} className="fx-seg">
              <rect x={x} y={554} width={s.w} height={36} className={`fx-bar ${s.kind}`} />
              <text x={x + s.w / 2} y={577} textAnchor="middle" className="fx-seg-t">{s.name}</text>
              <text x={x + s.w / 2} y={608} textAnchor="middle" className="fx-mono muted">{s.sub}</text>
            </g>
          );
        })}
        <rect x={190} y={554} width={1106} height={36} rx={6} className="fx-seg-frame" />
        <text x={190} y={642} className="fx-note">One thread owns all the data, so there are no locks and each command is atomic. The price: while one command runs, nobody else is served.</text>
        <text x={190} y={662} className="fx-note">Measured on one 2.1 GHz core: 160,000 GET/s, 666,000 with pipelining. Disk and replicas never block a command; slow commands do.</text>
        <text x={190} y={694} className="fx-mono muted">1 a client sends GET · 2 epoll wakes the main thread · 3 look the key up in the keyspace · 4 reply through the socket buffer</text>
        <text x={190} y={712} className="fx-mono muted">5 writes go to the AOF, a bio thread fsyncs once a second · 6 and stream to replicas · 7 BGSAVE forks a child that writes the RDB</text>
      </svg>
    </Frame>
  );
}

/* --------------------------- timeline --------------------------- */

const ROW0 = 56;
const ROW_H = 42;
const ROWS: { name: string; sub: string }[] = [
  { name: 'Client A', sub: 'GET, all day long' },
  { name: 'Client B', sub: 'SET, all day long' },
  { name: 'Client C', sub: 'runs KEYS * once' },
  { name: 'Main thread', sub: 'the only one with data' },
  { name: 'bio thread', sub: 'fsync, lazy free' },
  { name: 'Fork child', sub: 'BGSAVE' },
  { name: 'Replica', sub: 'async stream' },
];
const { rowY, barBot, Bar, Hand } = makeTimeline(ROW0, ROW_H);

export function RedisTimeline() {
  const ids = useIds();
  return (
    <Frame title="One thread, everyone in line" caption="Redis 7.0 · one core · measured · not to scale">
      <svg viewBox="0 0 1320 558" role="img" aria-label="Timeline of Redis: the main thread serves clients A and B in microseconds, a KEYS * from client C makes them wait 317 ms, BGSAVE forks a child, a bio thread fsyncs the AOF, and writes stream to a replica">
        <Defs ids={ids} />
        <Legend x={384} y={18} ids={ids} items={['work', 'heavy', 'waiting', 'queued', 'req']} />
        {ROWS.map((row, r) => (
          <g key={row.name}>
            <rect x={12} y={rowY(r)} width={1296} height={ROW_H} className={`fx-row ${r % 2 ? 'alt' : ''} ${r === 3 ? 'worker' : ''}`} />
            <text x={26} y={rowY(r) + 19} className="fx-row-t">{row.name}</text>
            <text x={26} y={rowY(r) + 34} className="fx-mono muted">{row.sub}</text>
          </g>
        ))}
        <text x={750} y={46} textAnchor="middle" className="fx-zone-t">A FEW HUNDRED MILLISECONDS OF ONE REDIS</text>

        {/* main thread */}
        <Bar ids={ids} r={3} x1={210} x2={240} kind="tomcat" label="A" />
        <Bar ids={ids} r={3} x1={240} x2={270} kind="tomcat" label="B" />
        <Bar ids={ids} r={3} x1={270} x2={300} kind="sleep" />
        <Bar ids={ids} r={3} x1={300} x2={640} kind="heavy" label="C · KEYS * · 332 ms" />
        <Bar ids={ids} r={3} x1={640} x2={670} kind="tomcat" label="A" />
        <Bar ids={ids} r={3} x1={670} x2={700} kind="tomcat" label="B" />
        <Bar ids={ids} r={3} x1={700} x2={760} kind="heavy" label="fork()" />
        <Bar ids={ids} r={3} x1={760} x2={790} kind="tomcat" label="A" />
        <Bar ids={ids} r={3} x1={790} x2={820} kind="tomcat" label="B" />
        <Bar ids={ids} r={3} x1={820} x2={1290} kind="infra" label="keeps serving A and B, about 6 µs per command" />

        {/* clients */}
        <Bar ids={ids} r={0} x1={210} x2={240} kind="tomcat" />
        <Bar ids={ids} r={0} x1={240} x2={320} kind="parked" />
        <Bar ids={ids} r={0} x1={320} x2={640} kind="held" label="GET sent, waiting" />
        <Bar ids={ids} r={0} x1={640} x2={670} kind="tomcat" />
        <Bar ids={ids} r={0} x1={670} x2={760} kind="parked" />
        <Bar ids={ids} r={0} x1={760} x2={790} kind="tomcat" />
        <Bar ids={ids} r={0} x1={790} x2={1290} kind="parked" />
        <Bar ids={ids} r={1} x1={240} x2={270} kind="tomcat" />
        <Bar ids={ids} r={1} x1={270} x2={400} kind="parked" />
        <Bar ids={ids} r={1} x1={400} x2={670} kind="held" label="SET sent, waiting" />
        <Bar ids={ids} r={1} x1={670} x2={700} kind="tomcat" />
        <Bar ids={ids} r={1} x1={700} x2={790} kind="held" />
        <Bar ids={ids} r={1} x1={790} x2={820} kind="tomcat" />
        <Bar ids={ids} r={1} x1={820} x2={1290} kind="parked" />
        <Bar ids={ids} r={2} x1={210} x2={300} kind="parked" />
        <Bar ids={ids} r={2} x1={300} x2={640} kind="heavy" label="KEYS * walks all 1M keys" />
        <Bar ids={ids} r={2} x1={640} x2={1290} kind="parked" />

        {/* beside the main thread */}
        <Bar ids={ids} r={4} x1={280} x2={340} kind="yours" label="fsync" />
        <Bar ids={ids} r={4} x1={930} x2={990} kind="yours" label="fsync" />
        <text x={540} y={rowY(4) + 22} textAnchor="middle" className="fx-mono muted">appendfsync everysec: AOF fsync once a second</text>
        <Bar ids={ids} r={5} x1={760} x2={1290} kind="yours" label="writes dump.rdb: 904 MB of data → 179 MB file in 10 s" />
        <Bar ids={ids} r={6} x1={272} x2={300} kind="net" />
        <Bar ids={ids} r={6} x1={702} x2={730} kind="net" />
        <Bar ids={ids} r={6} x1={822} x2={850} kind="net" />
        <text x={1090} y={rowY(6) + 22} textAnchor="middle" className="fx-mono muted">SETs are sent on after they ran; nobody waits for it</text>
        <Hand ids={ids} x={760} from={3} to={5} />
        <Hand ids={ids} x={270} from={3} to={6} />
        <Step at={[740, barBot(4) + 9]} n={7} kind="idle" />
        <Step at={[284, barBot(5) + 9]} n={6} />

        <Card x={12} y={370} title="One command at a time" lines={[
          'Each GET or SET took about 6 µs: 160,000 per second',
          'on one core, 666,000 with pipelining. No locks are',
          'needed, because only one thread touches the data.',
        ]} />
        <Card x={452} y={370} title="A slow command stops everyone" lines={[
          'KEYS * over 1M keys ran for 332 ms, and another',
          "client's PING waited 317 ms. DEL of a 2M-field hash",
          'took 402 ms; UNLINK freed it on a bio thread instead.',
        ]} />
        <Card x={892} y={370} title="Persistence runs beside it" lines={[
          'BGSAVE paused the main thread 11.6 ms to fork 904 MB,',
          'then a child wrote the RDB; copy-on-write cost 65 MB.',
          'AOF everysec: fsync on a bio thread, once a second.',
        ]} />
        <text x={12} y={526} className="fx-note">Measured with Redis 7.0.15 on one 2.1 GHz core (scripts/experiments/redis). Step numbers match the anatomy. Bars are not to scale.</text>
      </svg>
    </Frame>
  );
}
