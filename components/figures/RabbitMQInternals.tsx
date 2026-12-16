'use client';

/**
 * "How it works inside" figures for RabbitMQ:
 *   <RabbitMQAnatomy />  - a publisher's connection and channels, the exchange's routing table, a quorum queue
 *                          (Raft leader), a classic queue and a stream, BEAM schedulers, resource alarms,
 *                          the WAL and followers, consumers with prefetch; steps; one message's life.
 *   <RabbitMQTimeline /> - lanes for a publisher, the quorum leader, its followers, a consumer and the disk check:
 *                          confirms wait for a majority, prefetch caps unacked messages, an alarm blocks publishers.
 * Numbers from scripts/experiments/rabbitmq (RabbitMQ 3.12.1, two 2.1 GHz cores).
 */

import { Card, Defs, Edge, Frame, Legend, Part, Pill, Step, makeTimeline, useIds } from './parts';

const LIFE: { w: number; name: string; sub: string; kind: string }[] = [
  { w: 120, name: 'publish', sub: 'basic.publish', kind: 'serve' },
  { w: 110, name: 'route', sub: 'exchange bindings', kind: 'serve' },
  { w: 240, name: 'append + replicate', sub: 'leader WAL, 2 followers', kind: 'heavy' },
  { w: 130, name: 'confirm', sub: 'majority has it', kind: 'serve' },
  { w: 150, name: 'ready', sub: 'until prefetch has room', kind: 'sleep' },
  { w: 110, name: 'deliver', sub: 'pushed', kind: 'serve' },
  { w: 136, name: 'your handler', sub: 'unacked meanwhile', kind: 'heavy' },
  { w: 110, name: 'ack', sub: 'message deleted', kind: 'serve' },
];

export function RabbitMQAnatomy() {
  const ids = useIds();
  let sx = 190;
  return (
    <Frame title="Inside RabbitMQ: from publish to ack" caption="one node of three · Erlang processes · quorum queue · measured on two cores">
      <svg viewBox="0 0 1320 734" role="img" aria-label="RabbitMQ internals: a publisher's connection and channels, an exchange routing to a quorum queue, a classic queue and a stream, Erlang schedulers, resource alarms, the write-ahead log and two followers, consumers with prefetch, and the life of one message">
        <Defs ids={ids} />
        <Legend x={384} y={20} ids={ids} items={['thread', 'queue', 'config', 'req', 'res', 'idle']} />

        {/* zones */}
        <rect x={12} y={40} width={136} height={480} rx={16} className="fx-zone" />
        <text x={26} y={62} className="fx-zone-t">PUBLISHER</text>
        <rect x={160} y={40} width={620} height={480} rx={16} className="fx-zone jvm" />
        <text x={174} y={62} className="fx-zone-t">RABBITMQ NODE 1 · ERLANG VM</text>
        <rect x={792} y={40} width={300} height={480} rx={16} className="fx-zone os" />
        <text x={806} y={62} className="fx-zone-t">DISK AND CLUSTER</text>
        <rect x={1104} y={40} width={204} height={480} rx={16} className="fx-zone" />
        <text x={1118} y={62} className="fx-zone-t">CONSUMERS</text>

        {/* publisher */}
        <Part x={24} y={200} w={112} h={136} title="Orders" kind="client">
          <text x={38} y={246} className="fx-sub">Spring AMQP</text>
          <text x={38} y={263} className="fx-sub">RabbitTemplate</text>
          <text x={38} y={290} className="fx-mono">1 connection</text>
          <text x={38} y={306} className="fx-mono">channel per</text>
          <text x={38} y={322} className="fx-mono">thread</text>
        </Part>

        {/* the node */}
        <Part x={176} y={92} w={190} h={130} title="Connection" sub="reader, writer, channels" kind="thread" chip="processes">
          <text x={190} y={152} className="fx-mono">conn 7 · TCP 5672</text>
          <text x={190} y={168} className="fx-mono">├ channel 1</text>
          <text x={190} y={184} className="fx-mono">└ channel 2</text>
          <Pill x={190} y={194} text="heartbeat 60s" />
        </Part>
        <Part x={176} y={240} w={190} h={130} title="Exchange · orders" sub="topic: a routing table" kind="ctr">
          <text x={190} y={300} className="fx-mono">order.created</text>
          <text x={190} y={316} className="fx-mono">  → email-jobs</text>
          <text x={190} y={334} className="fx-mono">order.#</text>
          <text x={190} y={350} className="fx-mono">  → audit-log</text>
        </Part>
        <Part x={382} y={92} w={382} h={150} title="Quorum queue · email-jobs" sub="one Raft leader process; replicas on 2 other nodes" kind="queue" chip="Raft leader">
          {Array.from({ length: 14 }).map((_, i) => (
            <rect key={i} x={396 + i * 24} y={152} width={20} height={16} rx={3} className={`fx-slot ${i < 2 ? 'full res' : i < 9 ? 'full' : ''}`} />
          ))}
          <text x={396} y={190} className="fx-mono">2 unacked · 7 ready · FIFO</text>
          <Pill x={396} y={202} text="delivery-limit 20" />
          <Pill x={540} y={202} text="consumer_timeout 30 min" />
        </Part>
        <Part x={382} y={256} w={186} h={114} title="Classic queue" sub="audit-log · one process" kind="queue">
          <text x={396} y={318} className="fx-mono">no replicas;</text>
          <text x={396} y={334} className="fx-mono">pages to disk</text>
          <text x={396} y={354} className="fx-sub small">lost if node 1 is lost</text>
        </Part>
        <Part x={580} y={256} w={184} h={114} title="Stream" sub="order-log · append-only" kind="queue">
          <text x={594} y={318} className="fx-mono">read by offset;</text>
          <text x={594} y={334} className="fx-mono">nothing deleted</text>
          <text x={594} y={354} className="fx-sub small">until retention says so</text>
        </Part>
        <Part x={176} y={388} w={380} h={112} title="Schedulers" sub="every connection, channel and queue is a process" kind="thread" chip="1 per core">
          {[0, 1].map((i) => (
            <g key={i} className="fx-lane busy">
              <text x={190} y={450 + i * 16} className="fx-mono lane">S{i + 1}</text>
              {[0, 1, 2, 3, 4].map((k) => (
                <rect key={k} x={216 + k * 66} y={441 + i * 16} width={58} height={10} rx={3} className={`fx-lane-bar ${(k + i) % 3 === 0 ? 'heavy' : ''}`} />
              ))}
            </g>
          ))}
          <text x={190} y={490} className="fx-mono muted">preemptive: no process can hog a core</text>
        </Part>
        <Part x={568} y={388} w={196} h={112} title="Resource alarms" sub="block every publisher" kind="ctr">
          <Pill x={582} y={436} text="memory watermark 0.6" />
          <Pill x={582} y={464} text="disk_free_limit 50MB" />
        </Part>

        {/* disk and cluster */}
        <Part x={808} y={92} w={268} h={96} title="Write-ahead log" sub="one WAL per node, then segment files" kind="os">
          <text x={822} y={152} className="fx-mono">fsync, then count the</text>
          <text x={822} y={168} className="fx-mono">write as stored</text>
        </Part>
        <Part x={808} y={204} w={268} h={76} title="Message store" sub="classic queue and stream files" kind="os" />
        <Part x={808} y={296} w={268} h={126} title="Followers" sub="Raft: a majority must store it" kind="">
          <Part x={822} y={346} w={116} h={40} title="node 2" kind="os" />
          <Part x={948} y={346} w={116} h={40} title="node 3" kind="os" />
          <Pill x={822} y={396} text="quorum 2 of 3" />
        </Part>
        <text x={942} y={452} textAnchor="middle" className="fx-sub small">a new leader is elected in seconds</text>
        <text x={942} y={470} textAnchor="middle" className="fx-sub small">if node 1 goes away</text>

        {/* consumers */}
        <Part x={1116} y={150} w={180} h={150} title="Email worker" kind="client">
          <text x={1130} y={196} className="fx-sub">@RabbitListener</text>
          <text x={1130} y={222} className="fx-mono">unacked ≤ prefetch</text>
          <text x={1130} y={238} className="fx-mono">ack after work</text>
          <Pill x={1130} y={256} text="prefetch 250" />
        </Part>
        <Part x={1116} y={318} w={180} h={92} title="Audit worker" kind="client">
          <text x={1130} y={364} className="fx-mono">reads audit-log</text>
          <text x={1130} y={380} className="fx-mono">manual ack</text>
        </Part>

        {/* the message path */}
        <Edge ids={ids} pts={[[80, 200], [80, 157], [174, 157]]} label="publish" labelAt={[124, 148]} />
        <Edge ids={ids} pts={[[271, 222], [271, 238]]} />
        <Edge ids={ids} pts={[[366, 296], [374, 296], [374, 172], [380, 172]]} />
        <Edge ids={ids} pts={[[366, 340], [380, 340]]} />
        <Edge ids={ids} pts={[[764, 140], [806, 140]]} />
        <Edge ids={ids} pts={[[764, 226], [786, 226], [786, 366], [820, 366]]} />
        <Edge ids={ids} kind="res" pts={[[560, 92], [560, 78], [60, 78], [60, 198]]} label="confirm (basic.ack)" labelAt={[480, 72]} />
        <Edge ids={ids} pts={[[720, 92], [720, 70], [1206, 70], [1206, 148]]} label="deliver" labelAt={[1040, 64]} />
        <Edge ids={ids} kind="res" pts={[[1116, 270], [1100, 270], [1100, 196], [766, 196]]} label="ack" labelAt={[940, 192]} />
        <Edge ids={ids} kind="idle" pts={[[666, 388], [666, 380], [124, 380], [124, 338]]} />
        <Step at={[80, 180]} n={1} />
        <Step at={[374, 234]} n={2} />
        <Step at={[786, 140]} n={3} />
        <Step at={[786, 300]} n={3} />
        <Step at={[60, 120]} n={4} kind="res" />
        <Step at={[1206, 110]} n={5} />
        <Step at={[1100, 234]} n={6} kind="res" />
        <Step at={[300, 380]} n={7} kind="idle" />

        {/* one message's life */}
        <text x={28} y={566} className="fx-zone-t">ONE MESSAGE</text>
        <text x={28} y={587} className="fx-title">its life</text>
        <text x={28} y={605} className="fx-sub">not to scale</text>
        {LIFE.map((s, i) => {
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
        <text x={190} y={642} className="fx-note">The broker owns a message until a consumer acks it. Confirms tell the publisher it is safe; acks tell the broker it can delete it.</text>
        <text x={190} y={662} className="fx-note">Measured at a steady 1,000 msg/s: 1.48 ms median from publish to delivery on a 3-node quorum queue, 0.38 ms on a classic queue.</text>
        <text x={190} y={694} className="fx-mono muted">1 publish on a channel · 2 the exchange matches bindings · 3 the leader writes its WAL and replicates · 4 a majority has it: confirm</text>
        <text x={190} y={712} className="fx-mono muted">5 deliver while unacked &lt; prefetch · 6 the consumer acks and the message is deleted · 7 an alarm blocks every publishing connection</text>
      </svg>
    </Frame>
  );
}

/* --------------------------- timeline --------------------------- */

const ROW0 = 56;
const ROW_H = 42;
const ROWS: { name: string; sub: string }[] = [
  { name: 'Publisher', sub: 'async confirms' },
  { name: 'Quorum leader', sub: 'email-jobs, node 1' },
  { name: 'Followers', sub: 'node 2 and node 3' },
  { name: 'Consumer', sub: 'prefetch 2, manual ack' },
  { name: 'Disk check', sub: 'disk_free_limit' },
];
const { rowY, barBot, Bar, Hand } = makeTimeline(ROW0, ROW_H);

export function RabbitMQTimeline() {
  const ids = useIds();
  return (
    <Frame title="Confirms, prefetch and a blocked publisher" caption="quorum queue on 3 nodes · measured · not to scale">
      <svg viewBox="0 0 1320 474" role="img" aria-label="Timeline of RabbitMQ: a publisher sends three messages, the quorum leader replicates them and confirms after a majority stored them, the consumer gets two at a time because of prefetch, and a disk alarm blocks the publisher for ten seconds">
        <Defs ids={ids} />
        <Legend x={384} y={18} ids={ids} items={['work', 'heavy', 'waiting', 'queued', 'req', 'res']} />
        {ROWS.map((row, r) => (
          <g key={row.name}>
            <rect x={12} y={rowY(r)} width={1296} height={ROW_H} className={`fx-row ${r % 2 ? 'alt' : ''} ${r === 1 ? 'worker' : ''}`} />
            <text x={26} y={rowY(r) + 19} className="fx-row-t">{row.name}</text>
            <text x={26} y={rowY(r) + 34} className="fx-mono muted">{row.sub}</text>
          </g>
        ))}

        {/* publisher */}
        <Bar ids={ids} r={0} x1={210} x2={290} kind="tomcat" label="m1 m2 m3" />
        <Bar ids={ids} r={0} x1={290} x2={420} kind="parked" />
        <Bar ids={ids} r={0} x1={420} x2={840} kind="tomcat" label="keeps publishing; confirms arrive in the background" />
        <Bar ids={ids} r={0} x1={840} x2={1120} kind="held" label="connection.blocked: no publishing for 10 s" />
        <Bar ids={ids} r={0} x1={1120} x2={1290} kind="tomcat" label="resumes" />

        {/* leader */}
        <Bar ids={ids} r={1} x1={240} x2={330} kind="infra" label="append m1-m3" />
        <Bar ids={ids} r={1} x1={330} x2={404} kind="parked" />
        <Bar ids={ids} r={1} x1={404} x2={444} kind="infra" label="m1 m2" />
        <Bar ids={ids} r={1} x1={444} x2={580} kind="held" label="m3 ready, prefetch full" />
        <Bar ids={ids} r={1} x1={584} x2={620} kind="infra" label="m3" />

        {/* followers */}
        <Bar ids={ids} r={2} x1={262} x2={392} kind="net" label="store + fsync" />

        {/* consumer */}
        <Bar ids={ids} r={3} x1={210} x2={424} kind="parked" />
        <Bar ids={ids} r={3} x1={424} x2={580} kind="yours" label="handle m1 (m2 waits)" />
        <Bar ids={ids} r={3} x1={580} x2={720} kind="yours" label="handle m2" />
        <Bar ids={ids} r={3} x1={720} x2={860} kind="yours" label="handle m3" />
        <Bar ids={ids} r={3} x1={860} x2={1290} kind="parked" />

        {/* disk alarm */}
        <Bar ids={ids} r={4} x1={840} x2={1120} kind="heavy" label="free disk under the limit: alarm" />
        <text x={520} y={rowY(4) + 22} textAnchor="middle" className="fx-mono muted">checked every few seconds; the same happens for memory</text>

        <Hand ids={ids} x={226} from={0} to={1} />
        <Hand ids={ids} x={262} from={1} to={2} />
        <Hand ids={ids} x={392} from={2} to={1} kind="res" />
        <Hand ids={ids} x={396} from={1} to={0} kind="res" />
        <Hand ids={ids} x={424} from={1} to={3} />
        <Hand ids={ids} x={580} from={3} to={1} kind="res" />
        <Hand ids={ids} x={840} from={4} to={0} kind="idle" />
        <Step at={[226, 108]} n={1} />
        <Step at={[262, barBot(2) + 9]} n={3} />
        <Step at={[378, 108]} n={4} kind="res" />
        <Step at={[566, barBot(3) + 9]} n={6} kind="res" />
        <Step at={[826, barBot(3) + 9]} n={7} kind="idle" />

        <Card x={12} y={286} title="Confirms wait for a majority" lines={[
          'A quorum queue confirms after 2 of 3 nodes stored',
          'the message: 1.48 ms median at 1,000 msg/s, against',
          '0.38 ms for a classic queue that has no replicas.',
        ]} />
        <Card x={452} y={286} title="Prefetch caps unacked messages" lines={[
          'One Java consumer, 1 KB persistent messages:',
          'prefetch 1 took 6,300 msg/s, prefetch 100 took',
          '24,900, auto-ack 41,200 (but a crash loses them).',
        ]} />
        <Card x={892} y={286} title="Alarms stop publishers only" lines={[
          'With free disk under the limit, publishing went from',
          '5,000 msg/s to zero for 10 s, and was back to 5,000',
          'within a second of the alarm clearing.',
        ]} />
        <text x={12} y={448} className="fx-note">Measured with RabbitMQ 3.12.1 on two 2.1 GHz cores (scripts/experiments/rabbitmq). Step numbers match the anatomy. Bars are not to scale.</text>
      </svg>
    </Frame>
  );
}
