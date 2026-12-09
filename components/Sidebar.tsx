'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { NavCategory } from '@/lib/catalog';
import { useCompleted } from '@/lib/progress';

export default function Sidebar({ nav }: { nav: NavCategory[] }) {
  const pathname = usePathname();
  const { completed } = useCompleted();
  const currentId = pathname.match(/\/topics\/([^/]+)/)?.[1];

  return (
    <nav className="sidebar" aria-label="Topics">
      {nav.map((cat) => {
        const live = cat.topics.filter((t) => t.written);
        const done = live.filter((t) => completed.includes(t.id)).length;
        return (
          <div key={cat.id} className="sb-group">
            <div className="sb-head">
              <span className="sb-bar" style={{ background: cat.color }} />
              {cat.short}
              <span className="sb-count">{live.length ? `${done}/${live.length}` : 'soon'}</span>
            </div>
            {live.length > 0 && (
              <div className="sb-prog">
                <i style={{ width: `${(100 * done) / live.length}%`, background: cat.color }} />
              </div>
            )}
            {cat.topics.map((t) => {
              const isCurrent = t.id === currentId;
              const isDone = completed.includes(t.id);
              const state = !t.written ? 'soon' : isCurrent ? 'current' : isDone ? 'done' : 'todo';
              const mark =
                isDone ? <span className="st st-done">✓</span>
                : isCurrent ? <span className="st st-cur" style={{ borderColor: cat.color }}><i style={{ background: cat.color }} /></span>
                : !t.written ? <span className="st st-soon" />
                : <span className="st st-todo" />;
              const inner = (
                <>
                  {mark}
                  <span>{t.name}</span>
                </>
              );
              return t.written ? (
                <Link key={t.id} href={`/topics/${t.id}/`} className={`sb-item ${state}`} style={isCurrent ? { color: cat.color } : undefined}>
                  {inner}
                </Link>
              ) : (
                <span key={t.id} className="sb-item soon" title="Coming soon">{inner}</span>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}
