'use client';

import { useState, type ReactNode } from 'react';

/** Switch between related diagrams, e.g. "(a) Full handshake" vs "(b) Resumption". */
export default function DiagramTabs({ tabs }: { tabs: { label: string; content: ReactNode }[] }) {
  const [i, setI] = useState(0);
  return (
    <div className="diagram-tabs">
      <div className="dt-bar" role="tablist">
        {tabs.map((t, k) => (
          <button key={t.label} role="tab" aria-selected={k === i} className={k === i ? 'on' : ''} onClick={() => setI(k)}>
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t, k) => (
        <div key={t.label} hidden={k !== i}>{t.content}</div>
      ))}
    </div>
  );
}
