/**
 * "Where does this component sit?" diagrams of one reference system, ShopNow, an online shop.
 * Every topic shows the same system with its own component highlighted, so readers build one
 * mental picture and see each new component's place in it.
 *
 * Two layouts:
 *   variant="flow"  - left-to-right request path through zones (Template A)
 *   variant="stack" - layered tiers inside cloud boundaries, with replicas (Template B)
 *
 * Usage in MDX:
 *   <SystemMap variant="flow" highlight={['nginx']} role={{ title: '...', points: ['...'] }} />
 */

type NodeId =
  | 'client' | 'dns' | 'cdn' | 'lb' | 'nginx' | 'gateway'
  | 'orders' | 'users' | 'payments' | 'redis' | 'rabbitmq' | 'db' | 'kafka' | 'idp' | 'obs';

interface NodeDef { label: string; sub: string; topic?: string }

const NODES: Record<NodeId, NodeDef> = {
  client: { label: 'Clients', sub: 'Browser · Mobile app' },
  dns: { label: 'DNS', sub: 'shop.com → IP', topic: 'dns' },
  cdn: { label: 'CDN + WAF', sub: 'Static files, DDoS', topic: 'cdn' },
  lb: { label: 'Load balancer', sub: 'Cloud L4 (NLB)', topic: 'load-balancers' },
  nginx: { label: 'Nginx', sub: 'TLS · buffering', topic: 'nginx' },
  gateway: { label: 'API gateway', sub: 'Auth · rate limits', topic: 'api-gateway' },
  orders: { label: 'Orders', sub: 'Spring Boot · Tomcat', topic: 'tomcat' },
  users: { label: 'Users', sub: 'Spring Boot · Tomcat', topic: 'tomcat' },
  payments: { label: 'Payments', sub: 'Spring Boot · Tomcat', topic: 'tomcat' },
  redis: { label: 'Redis', sub: 'Cache · sessions', topic: 'redis' },
  rabbitmq: { label: 'RabbitMQ', sub: 'Jobs · emails', topic: 'rabbitmq' },
  db: { label: 'PostgreSQL', sub: 'Orders · users' },
  kafka: { label: 'Kafka', sub: 'Order events', topic: 'kafka' },
  idp: { label: 'Identity provider', sub: 'OAuth 2.0 · OIDC' },
  obs: { label: 'Observability', sub: 'Logs · metrics · traces' },
};

interface Box { x: number; y: number; w: number; h: number }

export interface SystemMapProps {
  variant?: 'flow' | 'stack';
  /** Node ids to highlight, e.g. ['nginx'] or ['orders', 'users', 'payments'] for Tomcat. */
  highlight?: NodeId[];
  /** Short title for the caption, e.g. "Nginx in ShopNow". */
  title?: string;
  /** What the highlighted component does in this system. */
  role?: { title: string; points: string[] };
}

/* ----------------------------- shared drawing ----------------------------- */

function NodeBox({ id, box, on, dim, replicas = 1 }: { id: NodeId; box: Box; on: boolean; dim: boolean; replicas?: number }) {
  const n = NODES[id];
  const href = n.topic ? `../${n.topic}/` : undefined;
  const body = (
    <g className={`sm-node ${on ? 'on' : ''} ${dim ? 'dim' : ''}`}>
      {Array.from({ length: replicas - 1 }).map((_, i) => (
        <rect key={i} x={box.x + 6 * (replicas - 1 - i)} y={box.y - 6 * (replicas - 1 - i)} width={box.w} height={box.h} rx={12} className="sm-shadow" />
      ))}
      {on && <rect x={box.x - 5} y={box.y - 5} width={box.w + 10} height={box.h + 10} rx={16} className="sm-glow" />}
      <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={12} className="sm-box" />
      <text x={box.x + box.w / 2} y={box.y + box.h / 2 - 3} textAnchor="middle" className="sm-label">{n.label}</text>
      <text x={box.x + box.w / 2} y={box.y + box.h / 2 + 14} textAnchor="middle" className="sm-sub">{n.sub}</text>
      {replicas > 1 && (
        <g>
          <rect x={box.x + box.w - 26} y={box.y - 10} width={30} height={18} rx={9} className="sm-rep" />
          <text x={box.x + box.w - 11} y={box.y + 3} textAnchor="middle" className="sm-rep-t">×{replicas}</text>
        </g>
      )}
    </g>
  );
  return href ? <a href={href} aria-label={`${n.label} topic`}>{body}</a> : body;
}

function Defs() {
  return (
    <defs>
      <marker id="sm-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
        <path d="M0 0 L10 5 L0 10 z" className="sm-arrowhead" />
      </marker>
      <marker id="sm-arrow-on" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
        <path d="M0 0 L10 5 L0 10 z" className="sm-arrowhead on" />
      </marker>
    </defs>
  );
}

function RoleCard({ role, highlight }: { role?: SystemMapProps['role']; highlight: NodeId[] }) {
  if (!role) return null;
  return (
    <div className="sm-role">
      <div className="sm-role-head">
        <span className="sm-pin" />
        <b>{role.title}</b>
        <span className="sm-role-tag">{highlight.map((h) => NODES[h].label).filter((v, i, a) => a.indexOf(v) === i).join(' · ')}</span>
      </div>
      <ul>{role.points.map((p) => <li key={p}>{p}</li>)}</ul>
    </div>
  );
}

type Pt = [number, number];

/** A path through right-angle waypoints, with rounded corners. */
export function ortho(pts: Pt[], r = 8) {
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1], [x, y] = pts[i], [nx, ny] = pts[i + 1];
    const l1 = Math.hypot(x - px, y - py), l2 = Math.hypot(nx - x, ny - y);
    const k1 = Math.min(r, l1 / 2) / l1, k2 = Math.min(r, l2 / 2) / l2;
    d += ` L${x - (x - px) * k1} ${y - (y - py) * k1} Q${x} ${y} ${x + (nx - x) * k2} ${y + (ny - y) * k2}`;
  }
  const [lx, ly] = pts[pts.length - 1];
  return d + ` L${lx} ${ly}`;
}

interface Route {
  /** Highlighted when any of these nodes is highlighted. */
  nodes: NodeId[];
  pts: Pt[];
  arrow?: boolean;
  dashed?: boolean;
  label?: string;
  labelAt?: Pt;
  step?: number;
  stepAt?: Pt;
}

function Routes({ routes, highlight }: { routes: Route[]; highlight: NodeId[] }) {
  const any = highlight.length > 0;
  // Draw normal routes first so highlighted ones sit on top.
  const sorted = [...routes].sort((a, b) => Number(a.nodes.some((n) => highlight.includes(n))) - Number(b.nodes.some((n) => highlight.includes(n))));
  return (
    <>
      {sorted.map((e, i) => {
        const on = any && e.nodes.some((n) => highlight.includes(n));
        return (
          <g key={i} className={`sm-edge ${on ? 'on' : ''}`}>
            <path d={ortho(e.pts)} className={e.dashed ? 'sm-path dashed' : 'sm-path'} markerEnd={e.arrow === false ? undefined : `url(#sm-arrow${on ? '-on' : ''})`} />
            {e.label && e.labelAt && <text x={e.labelAt[0]} y={e.labelAt[1]} textAnchor="middle" className="sm-elabel">{e.label}</text>}
          </g>
        );
      })}
      {/* Step numbers last, so no line runs over them. */}
      {sorted.map((e, i) => e.step !== undefined && e.stepAt && (
        <g key={`s${i}`} className={`sm-edge ${any && e.nodes.some((n) => highlight.includes(n)) ? 'on' : ''}`}>
          <circle cx={e.stepAt[0]} cy={e.stepAt[1]} r={10} className="sm-step" />
          <text x={e.stepAt[0]} y={e.stepAt[1] + 4} textAnchor="middle" className="sm-step-t">{e.step}</text>
        </g>
      ))}
    </>
  );
}

/* ------------------------- Template A: request flow ------------------------ */

function Flow({ highlight }: { highlight: NodeId[] }) {
  const W = 118, H = 58, SW = 128;
  const col = (i: number) => 24 + i * 172;
  const mid = 215; // y of the main path
  const row = (y: number) => y - H / 2;
  const B: Partial<Record<NodeId, Box>> = {
    client: { x: col(0), y: row(mid), w: W, h: H },
    dns: { x: col(1), y: row(103), w: W, h: H },
    cdn: { x: col(1), y: row(mid), w: W, h: H },
    lb: { x: col(2), y: row(mid), w: W, h: H },
    nginx: { x: col(3), y: row(mid), w: W, h: H },
    gateway: { x: col(4), y: row(mid), w: W, h: H },
    orders: { x: col(5), y: row(133), w: SW, h: H },
    users: { x: col(5), y: row(mid), w: SW, h: H },
    payments: { x: col(5), y: row(297), w: SW, h: H },
    redis: { x: 1066, y: row(133), w: W, h: H },
    db: { x: 1066, y: row(mid), w: W, h: H },
    kafka: { x: 1066, y: row(297), w: W, h: H },
  };
  const r = (id: NodeId) => B[id]!.x + B[id]!.w;
  const l = (id: NodeId) => B[id]!.x - 2;
  const h = (a: NodeId, b: NodeId, y: number, label?: string, step?: number): Route => {
    const x1 = r(a), x2 = l(b), mx = (x1 + x2) / 2;
    return { nodes: [a, b], pts: [[x1, y], [x2, y]], label, labelAt: [mx, y - 9], step, stepAt: [mx, y + 17] };
  };
  const cx = (id: NodeId) => B[id]!.x + B[id]!.w / 2;
  const busX = (r('gateway') + l('orders')) / 2;
  const routes: Route[] = [
    { nodes: ['client', 'dns'], pts: [[cx('client'), B.client!.y], [cx('client'), 103], [l('dns'), 103]], dashed: true, label: 'lookup', labelAt: [cx('client') + 52, 94], step: 1, stepAt: [cx('client'), 152] },
    h('client', 'cdn', mid, 'HTTPS', 2),
    h('cdn', 'lb', mid, '/api', 3),
    h('lb', 'nginx', mid, 'TCP', 4),
    h('nginx', 'gateway', mid, 'HTTP', 5),
    { nodes: ['gateway', 'orders'], pts: [[r('gateway'), mid], [busX, mid], [busX, 133], [l('orders'), 133]] },
    { nodes: ['gateway', 'users'], pts: [[r('gateway'), mid], [l('users'), mid]], step: 6, stepAt: [busX, mid + 40], label: 'route', labelAt: [busX, mid - 9] },
    { nodes: ['gateway', 'payments'], pts: [[r('gateway'), mid], [busX, mid], [busX, 297], [l('payments'), 297]] },
    h('orders', 'redis', 133),
    h('users', 'db', mid, 'SQL', 7),
    h('payments', 'kafka', 297),
  ];
  const isOn = (id: NodeId) => highlight.includes(id);
  const any = highlight.length > 0;
  const headers: [string, number][] = [['CLIENT', cx('client')], ['EDGE', cx('cdn')], ['ENTRY', cx('lb')], ['PROXY', cx('nginx')], ['GATEWAY', cx('gateway')], ['SERVICES', cx('users')], ['DATA', cx('db')]];
  return (
    <svg viewBox="0 0 1200 372" role="img" aria-label="ShopNow request flow">
      <Defs />
      <rect x={8} y={38} width={338} height={322} rx={18} className="sm-zone" />
      <text x={24} y={60} className="sm-zone-t">INTERNET</text>
      <rect x={356} y={38} width={836} height={322} rx={18} className="sm-zone cloud" />
      <text x={372} y={60} className="sm-zone-t">CLOUD REGION · VPC</text>
      <rect x={col(4) - 14} y={78} width={col(5) + SW + 14 - (col(4) - 14)} height={270} rx={14} className="sm-zone k8s" />
      <text x={col(4)} y={97} className="sm-zone-t small">KUBERNETES CLUSTER</text>
      {headers.map(([t, x]) => <text key={t} x={x} y={24} textAnchor="middle" className="sm-col">{t}</text>)}
      <Routes routes={routes} highlight={highlight} />
      {(Object.keys(B) as NodeId[]).map((id) => (
        <NodeBox key={id} id={id} box={B[id]!} on={isOn(id)} dim={any && !isOn(id)} />
      ))}
    </svg>
  );
}

/* ------------------------ Template B: layered stack ------------------------ */

function Stack({ highlight }: { highlight: NodeId[] }) {
  const W = 156, H = 58, DW = 144;
  const tiers = [
    { label: 'Clients', y: 30, h: 84 },
    { label: 'Edge', y: 122, h: 96 },
    { label: 'Traffic', y: 236, h: 104 },
    { label: 'Application', y: 358, h: 104 },
    { label: 'Data & events', y: 480, h: 96 },
  ];
  const colX = [190, 432, 674]; // three columns, centers at x + W/2
  const B: Partial<Record<NodeId, Box>> = {
    client: { x: colX[1], y: 43, w: W, h: H },
    dns: { x: colX[0] + 90, y: 141, w: W, h: H },
    cdn: { x: colX[2] - 90, y: 141, w: W, h: H },
    lb: { x: colX[0], y: 262, w: W, h: H },
    nginx: { x: colX[1], y: 262, w: W, h: H },
    gateway: { x: colX[2], y: 262, w: W, h: H },
    orders: { x: colX[0], y: 384, w: W, h: H },
    users: { x: colX[1], y: 384, w: W, h: H },
    payments: { x: colX[2], y: 384, w: W, h: H },
    // Data row: four narrower boxes. Redis and Kafka stay under the service that uses them.
    redis: { x: colX[0] + 6, y: 500, w: DW, h: H },
    rabbitmq: { x: 356, y: 500, w: DW, h: H },
    db: { x: 520, y: 500, w: DW, h: H },
    kafka: { x: colX[2] + 6, y: 500, w: DW, h: H },
    idp: { x: 896, y: 262, w: 144, h: H },
    obs: { x: 896, y: 384, w: 144, h: H },
  };
  const replicas: Partial<Record<NodeId, number>> = { nginx: 2, gateway: 2, orders: 3, users: 3, payments: 3 };
  const cx = (id: NodeId) => B[id]!.x + B[id]!.w / 2;
  const top = (id: NodeId) => B[id]!.y - 2;
  const bot = (id: NodeId) => B[id]!.y + H;
  const midY = (id: NodeId) => B[id]!.y + H / 2;
  const right = (id: NodeId) => B[id]!.x + B[id]!.w;
  const left = (id: NodeId) => B[id]!.x - 2;
  const busY = 352;
  const dataBus = 471;
  const routes: Route[] = [
    { nodes: ['client', 'dns'], pts: [[cx('client'), bot('client')], [cx('client'), 122], [cx('dns'), 122], [cx('dns'), top('dns')]], dashed: true, label: 'lookup', labelAt: [cx('dns') + 40, 116] },
    { nodes: ['client', 'cdn'], pts: [[cx('client'), bot('client')], [cx('client'), 122], [cx('cdn'), 122], [cx('cdn'), top('cdn')]], label: 'HTTPS', labelAt: [cx('cdn') - 40, 116], step: 1, stepAt: [cx('client'), 122] },
    { nodes: ['cdn', 'lb'], pts: [[cx('cdn'), bot('cdn')], [cx('cdn'), 230], [cx('lb'), 230], [cx('lb'), top('lb')]], label: '/api', labelAt: [cx('lb') + 70, 224], step: 2, stepAt: [cx('nginx') + 60, 230] },
    { nodes: ['lb', 'nginx'], pts: [[right('lb'), midY('lb')], [left('nginx'), midY('nginx')]], label: 'TCP', labelAt: [(right('lb') + left('nginx')) / 2, midY('lb') - 9], step: 3, stepAt: [(right('lb') + left('nginx')) / 2, midY('lb') + 17] },
    { nodes: ['nginx', 'gateway'], pts: [[right('nginx'), midY('nginx')], [left('gateway'), midY('gateway')]], label: 'HTTP', labelAt: [(right('nginx') + left('gateway')) / 2, midY('nginx') - 9], step: 4, stepAt: [(right('nginx') + left('gateway')) / 2, midY('nginx') + 17] },
    { nodes: ['gateway', 'orders'], pts: [[cx('gateway'), bot('gateway')], [cx('gateway'), busY], [cx('orders'), busY], [cx('orders'), top('orders')]] },
    { nodes: ['gateway', 'users'], pts: [[cx('gateway'), bot('gateway')], [cx('gateway'), busY], [cx('users'), busY], [cx('users'), top('users')]], label: 'route', labelAt: [cx('users') + 120, busY - 7], step: 5, stepAt: [cx('users') + 60, busY] },
    { nodes: ['gateway', 'payments'], pts: [[cx('gateway'), bot('gateway')], [cx('payments'), top('payments')]] },
    { nodes: ['orders', 'redis'], pts: [[cx('orders'), bot('orders')], [cx('redis'), top('redis')]] },
    { nodes: ['orders', 'rabbitmq'], pts: [[cx('orders') + 40, bot('orders')], [cx('orders') + 40, dataBus], [cx('rabbitmq'), dataBus], [cx('rabbitmq'), top('rabbitmq')]], label: 'jobs', labelAt: [cx('rabbitmq') - 34, dataBus - 6] },
    { nodes: ['users', 'db'], pts: [[cx('users'), bot('users')], [cx('users'), dataBus], [cx('db'), dataBus], [cx('db'), top('db')]], label: 'SQL', labelAt: [cx('db') - 30, dataBus - 6], step: 6, stepAt: [cx('users') + 26, dataBus] },
    { nodes: ['payments', 'kafka'], pts: [[cx('payments'), bot('payments')], [cx('kafka'), top('kafka')]] },
    { nodes: ['gateway', 'idp'], pts: [[right('gateway'), midY('gateway')], [left('idp'), midY('idp')]], dashed: true, label: 'JWKS', labelAt: [(right('gateway') + left('idp')) / 2, midY('gateway') - 9] },
    { nodes: ['payments', 'obs'], pts: [[right('payments'), midY('payments')], [left('obs'), midY('obs')]], dashed: true, label: 'traces', labelAt: [(right('payments') + left('obs')) / 2, midY('payments') - 9] },
  ];
  const isOn = (id: NodeId) => highlight.includes(id);
  const any = highlight.length > 0;
  return (
    <svg viewBox="0 0 1060 590" role="img" aria-label="ShopNow layered architecture">
      <Defs />
      {tiers.map((t, i) => (
        <g key={t.label}>
          <rect x={8} y={t.y} width={864} height={t.h} rx={14} className={`sm-tier ${i % 2 ? 'alt' : ''}`} />
          <text x={24} y={t.y + t.h / 2 + 5} className="sm-tier-t">{t.label}</text>
        </g>
      ))}
      <rect x={170} y={242} width={694} height={340} rx={16} className="sm-zone cloud" />
      <text x={184} y={574} className="sm-zone-t small">CLOUD REGION · VPC · 3 AVAILABILITY ZONES</text>
      <rect x={176} y={368} width={682} height={88} rx={12} className="sm-zone k8s" />
      <text x={850} y={450} textAnchor="end" className="sm-zone-t small">KUBERNETES</text>
      <rect x={884} y={242} width={168} height={230} rx={16} className="sm-zone" />
      <text x={968} y={462} textAnchor="middle" className="sm-zone-t small">PLATFORM</text>
      <Routes routes={routes} highlight={highlight} />
      {(Object.keys(B) as NodeId[]).map((id) => (
        <NodeBox key={id} id={id} box={B[id]!} on={isOn(id)} dim={any && !isOn(id)} replicas={replicas[id] ?? 1} />
      ))}
    </svg>
  );
}

export default function SystemMap({ variant = 'flow', highlight = [], title, role }: SystemMapProps) {
  return (
    <figure className={`diagram system-map sm-${variant}`}>
      <figcaption className="diagram-title">
        {title ?? 'Where it sits in a real system'}
        <span className="sm-caption">ShopNow, the reference online shop used in every topic</span>
      </figcaption>
      {variant === 'flow' ? <Flow highlight={highlight} /> : <Stack highlight={highlight} />}
      <RoleCard role={role} highlight={highlight} />
    </figure>
  );
}
