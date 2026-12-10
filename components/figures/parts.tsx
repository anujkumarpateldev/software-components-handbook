'use client';

/** Shared drawing pieces for the "how it works inside" figures (anatomy and timeline). */

import { useEffect, useId, useState, type ReactNode } from 'react';
import { ortho } from '../SystemMap';

export type LegendItem = 'thread' | 'queue' | 'setting' | 'held' | 'tomcat' | 'yours' | 'req' | 'res' | 'idle' | 'heavy' | 'sleep' | 'waiting' | 'work' | 'queued' | 'config' | 'others';

export type Pt = [number, number];

/* ------------------------------ shared pieces ----------------------------- */

export function useIds() {
  const raw = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return { arrow: `fx-a-${raw}`, arrowOk: `fx-ao-${raw}`, arrowMuted: `fx-am-${raw}`, hatch: `fx-h-${raw}` };
}
export type Ids = ReturnType<typeof useIds>;

export function Defs({ ids }: { ids: Ids }) {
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
export function Pill({ x, y, text }: { x: number; y: number; text: string }) {
  const w = text.length * 6.9 + 18;
  return (
    <g className="fx-pill">
      <rect x={x} y={y} width={w} height={20} rx={10} />
      <text x={x + w / 2} y={y + 14} textAnchor="middle">{text}</text>
    </g>
  );
}

/** Thread count chip in a box's top-right corner. */
export function Chip({ x, y, text }: { x: number; y: number; text: string }) {
  const w = text.length * 6.6 + 16;
  return (
    <g className="fx-chip">
      <rect x={x - w} y={y} width={w} height={19} rx={9.5} />
      <text x={x - w / 2} y={y + 13.5} textAnchor="middle">{text}</text>
    </g>
  );
}

export function Part({ x, y, w, h, title, sub, kind = '', chip, children }: {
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

export function Step({ at, n, kind = 'req' }: { at: Pt; n: number | string; kind?: string }) {
  return (
    <g className={`fx-step ${kind}`}>
      <circle cx={at[0]} cy={at[1]} r={11} />
      <text x={at[0]} y={at[1] + 4} textAnchor="middle">{n}</text>
    </g>
  );
}

export function Edge({ pts, ids, kind = 'req', label, labelAt, arrow = true }: {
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

export function Legend({ x, y, ids, items }: { x: number; y: number; ids: Ids; items: LegendItem[] }) {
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
    if (it === 'work') g(<rect x={0} y={-7} width={24} height={14} rx={3} className="fx-bar tomcat" />, 'worker busy', 24);
    if (it === 'queued') g(<rect x={0} y={-7} width={24} height={14} rx={3} fill={`url(#${ids.hatch})`} className="fx-sw-held" />, 'ready, waiting for the worker', 24);
    if (it === 'config') g(<rect x={0} y={-7} width={24} height={14} rx={7} className="fx-sw-pill" />, 'setting', 24);
    if (it === 'others') g(<rect x={0} y={-7} width={24} height={14} rx={3} className="fx-bar infra" />, 'serving other requests', 24);
    if (it === 'heavy') g(<rect x={0} y={-7} width={24} height={14} rx={3} className="fx-bar heavy" />, 'CPU-heavy, others wait', 24);
    if (it === 'sleep') g(<rect x={0} y={-7} width={24} height={14} rx={3} className="fx-bar sleep" />, 'asleep in epoll_wait', 24);
    if (it === 'waiting') g(<rect x={0} y={-7} width={24} height={14} rx={3} className="fx-bar parked" />, 'waiting, no CPU', 24);
  }
  return <g>{out}</g>;
}

/** Figure frame with a "full size" button, since these pictures are wider than the text column. */
export function Frame({ title, caption, children }: { title: string; caption: string; children: ReactNode }) {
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


/* ------------------------------ timeline lanes ----------------------------- */

/** Lane helpers for a timeline whose rows start at row0 and are rowH tall. */
export function makeTimeline(row0: number, rowH: number) {
  const rowY = (r: number) => row0 + r * rowH;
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
  return { rowY, barTop, barBot, Bar, Hand };
}

export function Card({ x, y = 436, w = 416, title, lines }: { x: number; y?: number; w?: number; title: string; lines: string[] }) {
  return (
    <g className="fx-card">
      <rect x={x} y={y} width={w} height={122} rx={14} />
      <text x={x + 18} y={y + 28} className="fx-title">{title}</text>
      {lines.map((l, i) => <text key={i} x={x + 18} y={y + 52 + i * 20} className="fx-card-t">{l}</text>)}
    </g>
  );
}
