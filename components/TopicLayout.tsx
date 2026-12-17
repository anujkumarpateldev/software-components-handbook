'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { useCompleted } from '@/lib/progress';
import ReadAloud from '@/components/ReadAloud';

type Pillar = 'tech' | 'internals' | 'experience';
interface Heading { id: string; text: string; pillar: Pillar; top: number }

const PILLARS: { id: Pillar; label: string; hint: string }[] = [
  { id: 'tech', label: 'Tech', hint: 'What it is & how it fits' },
  { id: 'internals', label: 'Internals', hint: 'Protocol, OS & hardware' },
  { id: 'experience', label: 'Experience', hint: 'Production, vendors & market' },
];

/** Sections are grouped into the three pillars by the template's headings. */
function pillarFor(id: string, prev: Pillar): Pillar {
  if (id.startsWith('how-it-works') || id.startsWith('internals') || id.startsWith('build-it-yourself') || id.startsWith('in-java') || id.startsWith('advanced')) return 'internals';
  // "Who uses it and how" opens the Experience pillar in concept topics (see _concept-template.mdx).
  if (id.startsWith('in-production') || id.startsWith('who-uses-it')) return 'experience';
  return prev;
}

export default function TopicLayout({
  topicId,
  color,
  minutes,
  hero,
  next,
  children,
}: {
  topicId: string;
  color: string;
  minutes?: number;
  hero: ReactNode;
  next?: { id: string; name: string };
  children: ReactNode;
}) {
  const [headings, setHeadings] = useState<Heading[]>([]);
  const [scrollY, setScrollY] = useState(0);
  const [docH, setDocH] = useState(1);
  const { completed, toggle } = useCompleted();
  const isDone = completed.includes(topicId);

  useEffect(() => {
    const measure = () => {
      let pillar: Pillar = 'tech';
      const hs = Array.from(document.querySelectorAll<HTMLHeadingElement>('.prose h2[id]')).map((h) => {
        pillar = pillarFor(h.id, pillar);
        return { id: h.id, text: h.textContent?.replace(/(beginner|intermediate|expert)$/i, '').trim() ?? '', pillar, top: h.getBoundingClientRect().top + window.scrollY };
      });
      setHeadings(hs);
      setDocH(document.documentElement.scrollHeight);
    };
    const onScroll = () => setScrollY(window.scrollY);
    measure();
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', measure);
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measure);
      ro.disconnect();
    };
  }, []);

  const line = scrollY + 140;
  const activeIdx = headings.reduce((acc, h, i) => (h.top <= line ? i : acc), 0);
  const active = headings[activeIdx];

  const pillarRange = (p: Pillar) => {
    const hs = headings.filter((h) => h.pillar === p);
    if (!hs.length) return null;
    const start = hs[0].top;
    const nextH = headings.find((h) => h.top > hs[hs.length - 1].top && h.pillar !== p);
    const end = nextH ? nextH.top : docH;
    return { start, end, first: hs[0].id };
  };
  const pillarProgress = (p: Pillar) => {
    const r = pillarRange(p);
    if (!r) return 0;
    return Math.max(0, Math.min(1, (line - r.start) / (r.end - r.start)));
  };
  const share = { tech: 0.3, internals: 0.4, experience: 0.3 };

  return (
    <div className="topic-grid">
      <ReadAloud key={topicId} />
      <article className="topic">
        {hero}
        <div className="pillars">
          {PILLARS.map((p, i) => {
            const prog = isDone ? 1 : pillarProgress(p.id);
            const r = pillarRange(p.id);
            return (
              <a key={p.id} href={r ? `#${r.first}` : undefined} className={`pillar ${active?.pillar === p.id ? 'on' : ''}`} style={active?.pillar === p.id ? { borderColor: color, boxShadow: `0 5px 0 ${color}33` } : undefined}>
                <b><span className="pnum">{i + 1}</span> {p.label}</b>
                <small>{p.hint}{minutes ? ` · ${Math.round(minutes * share[p.id])} min` : ''}</small>
                <span className="pbar"><i style={{ width: `${prog * 100}%`, background: prog >= 1 ? 'var(--good)' : color }} /></span>
              </a>
            );
          })}
        </div>
        <div className="prose">{children}</div>
        <div className="topic-end">
          <button className={`complete-btn ${isDone ? 'done' : ''}`} onClick={() => toggle(topicId)}>
            {isDone ? '✓ Completed' : 'Mark as complete'}
          </button>
          {next && (
            <Link className="next-link" href={`/topics/${next.id}/`}>
              Next topic <b>{next.name} →</b>
            </Link>
          )}
        </div>
      </article>
      <aside className="toc">
        <h4>On this page</h4>
        {PILLARS.map((p) => {
          const hs = headings.filter((h) => h.pillar === p.id);
          if (!hs.length) return null;
          return (
            <div key={p.id} className="toc-group">
              <div className="toc-pillar">{p.label}</div>
              {hs.map((h) => {
                const idx = headings.indexOf(h);
                return (
                  <a key={h.id} href={`#${h.id}`} className={idx === activeIdx ? 'on' : idx < activeIdx ? 'read' : ''} style={idx === activeIdx ? { color, borderColor: color } : undefined}>
                    {h.text}
                  </a>
                );
              })}
            </div>
          );
        })}
        <button className={`complete-btn small ${isDone ? 'done' : ''}`} onClick={() => toggle(topicId)}>
          {isDone ? '✓ Completed' : 'Mark as complete'}
        </button>
      </aside>
    </div>
  );
}
