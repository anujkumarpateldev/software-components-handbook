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
