'use client';

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Interactive step-through sequence diagram.
 *
 * Each step is a message between two actors. For every step the reader can
 * "zoom" through depth levels, from the big picture down to the machine:
 *   overview -> protocol -> os -> hardware
 * Only the levels a step provides are shown.
 */

export type DepthLevel = 'overview' | 'protocol' | 'os' | 'hardware';

export interface DiagramStep {
  from: string;
  to: string;
  label: string;
  /** Optional short note drawn under the arrow, e.g. "encrypted" */
  note?: string;
  levels: Partial<Record<DepthLevel, ReactNode>>;
}

const LEVEL_LABELS: Record<DepthLevel, string> = {
  overview: 'Big picture',
  protocol: 'Protocol',
  os: 'OS / Kernel',
  hardware: 'Hardware',
};
const LEVEL_ORDER: DepthLevel[] = ['overview', 'protocol', 'os', 'hardware'];

export default function StepDiagram({
  title,
  actors,
  steps,
  levelLabels,
}: {
  title?: string;
  actors: string[];
  steps: DiagramStep[];
  /** Rename depth tabs, e.g. { os: 'JVM' } for a Java-focused diagram. */
  levelLabels?: Partial<Record<DepthLevel, string>>;
}) {
  const [current, setCurrent] = useState(0);
  const [level, setLevel] = useState<DepthLevel>('overview');
  // Measured label boxes, so each label gets a solid background that hides lifelines behind it.
  const labelRefs = useRef<(SVGTextElement | null)[]>([]);
  const [boxes, setBoxes] = useState<({ x: number; y: number; w: number; h: number } | null)[]>([]);
  const svgRef = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    const measure = () =>
      setBoxes(labelRefs.current.map((t) => {
        if (!t) return null;
        const b = t.getBBox();
        if (!b.width) return null; // hidden (e.g. inactive tab): measure again once shown
        return { x: b.x - 4, y: b.y - 1, w: b.width + 8, h: b.height + 2 };
      }));
    measure();
    const ro = new ResizeObserver(measure);
    if (svgRef.current) ro.observe(svgRef.current);
    return () => ro.disconnect();
  }, [steps]);

  const width = 640;
  const colGap = width / actors.length;
  const x = (name: string) => colGap * actors.indexOf(name) + colGap / 2;
  const top = 56;
  const rowH = 44;
  const height = top + steps.length * rowH + 24;

  const step = steps[current];
  const available = LEVEL_ORDER.filter((l) => step.levels[l] !== undefined);
  const activeLevel = available.includes(level) ? level : available[0];

  return (
    <figure className="diagram">
      {title && <figcaption className="diagram-title">{title}</figcaption>}
      <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title ?? 'Sequence diagram'}>
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="11" markerHeight="11" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
          </marker>
        </defs>
        {actors.map((a) => (
          <g key={a}>
            <rect x={x(a) - Math.min(70, colGap / 2 - 6)} y={8} width={Math.min(140, colGap - 12)} height={32} rx={6} className="actor-box" />
            <text x={x(a)} y={29} textAnchor="middle" className="actor-label" style={actors.length > 3 ? { fontSize: 12 } : undefined}>{a}</text>
            <line x1={x(a)} y1={40} x2={x(a)} y2={height - 8} className="lifeline" />
          </g>
        ))}
        {steps.map((s, i) => {
          const y = top + i * rowH + 16;
          const state = i === current ? 'active' : i < current ? 'done' : 'todo';
          const x1 = x(s.from);
          const x2 = x(s.to);
          const dir = x2 > x1 ? 1 : -1;
          return (
            <g key={i} className={`msg msg-${state}`} onClick={() => setCurrent(i)} style={{ cursor: 'pointer' }}>
              <line x1={x1} y1={y} x2={x2 - dir * 4} y2={y} markerEnd="url(#arrow)" />
              {boxes[i] && <rect x={boxes[i]!.x} y={boxes[i]!.y} width={boxes[i]!.w} height={boxes[i]!.h} rx={4} className="label-bg" />}
              <text ref={(el) => { labelRefs.current[i] = el; }} x={(x1 + x2) / 2} y={y - 7} textAnchor="middle" className="msg-label">
                {i + 1}. {s.label}
              </text>
              {s.note && (
                <text x={(x1 + x2) / 2} y={y + 15} textAnchor="middle" className="msg-note">{s.note}</text>
              )}
            </g>
          );
        })}
      </svg>

      <div className="diagram-controls">
        <button onClick={() => setCurrent((c) => Math.max(0, c - 1))} disabled={current === 0}>← Prev</button>
        <span>Step {current + 1} of {steps.length}</span>
        <button onClick={() => setCurrent((c) => Math.min(steps.length - 1, c + 1))} disabled={current === steps.length - 1}>Next →</button>
      </div>

      <div className="depth-tabs" role="tablist" aria-label="Depth level">
        {LEVEL_ORDER.map((l) => (
          <button
            key={l}
            role="tab"
            aria-selected={l === activeLevel}
            disabled={!available.includes(l)}
            className={l === activeLevel ? 'tab active' : 'tab'}
            onClick={() => setLevel(l)}
          >
            {levelLabels?.[l] ?? LEVEL_LABELS[l]}
          </button>
        ))}
      </div>
      <div className="depth-body">
        <strong>{current + 1}. {step.label}</strong>
        <div>{activeLevel ? step.levels[activeLevel] : null}</div>
      </div>
    </figure>
  );
}
