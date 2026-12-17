import type { ReactNode } from 'react';

/** Highlighted aside: tip, warning, or "in production" note. */
export function Callout({ type = 'note', title, children }: { type?: 'note' | 'warning' | 'production'; title?: string; children: ReactNode }) {
  const defaults = { note: 'Note', warning: 'Watch out', production: 'In production' };
  return (
    <aside className={`callout callout-${type}`}>
      <div className="callout-title">{title ?? defaults[type]}</div>
      <div>{children}</div>
    </aside>
  );
}

/** Marks a section's depth so readers can choose how far to go. */
export function Level({ of }: { of: 'beginner' | 'intermediate' | 'expert' }) {
  return <span className={`level level-${of}`}>{of}</span>;
}

/** A real-world incident or production problem. */
export function Incident({ title, when, children }: { title: string; when?: string; children: ReactNode }) {
  return (
    <div className="incident">
      <div className="incident-head">
        <strong>{title}</strong>
        {when && <span className="incident-when">{when}</span>}
      </div>
      {children}
    </div>
  );
}

/** Side-by-side advantages and disadvantages. */
export function ProsCons({ pros, cons }: { pros: string[]; cons: string[] }) {
  return (
    <div className="proscons">
      <div>
        <div className="proscons-head pros">Advantages</div>
        <ul>{pros.map((p) => <li key={p}>{p}</li>)}</ul>
      </div>
      <div>
        <div className="proscons-head cons">Disadvantages</div>
        <ul>{cons.map((c) => <li key={c}>{c}</li>)}</ul>
      </div>
    </div>
  );
}

/** An advanced, self-contained deep dive inside a topic. */
export function DeepDive({ title, question, children }: { title: string; question?: string; children: ReactNode }) {
  return (
    <section className="deepdive">
      <div className="dd-eyebrow">Deep dive</div>
      <h3 className="dd-title">{title}</h3>
      {question && <p className="dd-question">{question}</p>}
      <div className="dd-body">{children}</div>
    </section>
  );
}

/** Relative cost bars, e.g. CPU time per operation. Values share one scale. */
export function CostBars({ unit, rows }: { unit: string; rows: { label: string; value: number; note?: string; tone?: 'bad' | 'warn' | 'good' }[] }) {
  const max = Math.max(...rows.map((r) => r.value));
  return (
    <div className="costbars">
      {rows.map((r) => (
        <div key={r.label} className="cb-row">
          <span className="cb-label">{r.label}</span>
          <span className="cb-track">
            <i className={`cb-fill ${r.tone ?? 'warn'}`} style={{ width: `${Math.max(1.5, (100 * r.value) / max)}%` }} />
          </span>
          <span className="cb-val">{r.value.toLocaleString('en-US')} {unit}{r.note && <small> · {r.note}</small>}</span>
        </div>
      ))}
    </div>
  );
}

/** Concept topics: the technologies that use the concept, linking to their component topics. */
export function UsedBy({ items }: { items: { name: string; how: string; topic?: string }[] }) {
  return (
    <div className="usedby">
      <div className="usedby-head">Where you have already met this</div>
      <div className="usedby-grid">
        {items.map((it) => {
          const body = (
            <>
              <strong>{it.name}</strong>
              <span>{it.how}</span>
            </>
          );
          return it.topic ? (
            <a key={it.name} className="usedby-item" href={`../${it.topic}/`}>{body}</a>
          ) : (
            <div key={it.name} className="usedby-item">{body}</div>
          );
        })}
      </div>
    </div>
  );
}
