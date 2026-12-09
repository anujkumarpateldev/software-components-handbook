'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createPortal } from 'react-dom';
import type { SearchEntry } from '@/lib/catalog';

export default function Search({ index, written }: { index: SearchEntry[]; written: string[] }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === '/' && !open && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        setOpen(true);
      } else if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  useEffect(() => {
    if (open) {
      setQ('');
      setSel(0);
      setTimeout(() => input.current?.focus(), 0);
    }
  }, [open]);

  const results = useMemo(() => {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return index.filter((e) => !e.heading).slice(0, 8);
    return index
      .map((e) => {
        const hay = `${e.topicName} ${e.heading ?? ''} ${e.text}`.toLowerCase();
        if (!terms.every((t) => hay.includes(t))) return null;
        let score = 0;
        for (const t of terms) {
          if (e.topicName.toLowerCase().includes(t)) score += 5;
          if (e.heading?.toLowerCase().includes(t)) score += 3;
        }
        return { e, score };
      })
      .filter((x): x is { e: SearchEntry; score: number } => x !== null)
      .sort((a, b) => b.score - a.score)
      .slice(0, 12)
      .map((x) => x.e);
  }, [q, index]);

  const go = (e: SearchEntry) => {
    if (!written.includes(e.topicId)) return;
    setOpen(false);
    router.push(`/topics/${e.topicId}/${e.anchor ? `#${e.anchor}` : ''}`);
  };

  const snippet = (text: string) => {
    const t = q.toLowerCase().split(/\s+/).filter(Boolean)[0];
    if (!t) return text.slice(0, 110);
    const i = text.toLowerCase().indexOf(t);
    const start = Math.max(0, i - 40);
    return (start > 0 ? '…' : '') + text.slice(start, start + 120) + '…';
  };

  return (
    <>
      <button className="search-trigger" onClick={() => setOpen(true)} aria-label="Search">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <span>Search topics, concepts, configs…</span>
        <kbd>⌘K</kbd>
      </button>
      {open && createPortal(
        <div className="search-overlay" onClick={() => setOpen(false)}>
          <div className="search-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Search">
            <input
              ref={input}
              value={q}
              placeholder="Search for TLS handshake, kTLS, Tomcat connector…"
              onChange={(e) => { setQ(e.target.value); setSel(0); }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(results.length - 1, s + 1)); }
                if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
                if (e.key === 'Enter' && results[sel]) go(results[sel]);
              }}
            />
            <ul>
              {results.length === 0 && <li className="sr-empty">No results for “{q}”</li>}
              {results.map((r, i) => {
                const avail = written.includes(r.topicId);
                return (
                  <li
                    key={`${r.topicId}-${r.anchor ?? ''}-${i}`}
                    className={`sr ${i === sel ? 'sel' : ''} ${avail ? '' : 'na'}`}
                    onMouseEnter={() => setSel(i)}
                    onClick={() => go(r)}
                  >
                    <span className="sr-cat" style={{ color: r.color }}>{r.category}</span>
                    <span className="sr-title">
                      {r.topicName}
                      {r.heading && <> <span className="sr-sep">›</span> {r.heading}</>}
                      {!avail && <span className="sr-soon">coming soon</span>}
                    </span>
                    <span className="sr-text">{snippet(r.text)}</span>
                  </li>
                );
              })}
            </ul>
            <div className="search-foot"><kbd>↑</kbd><kbd>↓</kbd> to move <kbd>↵</kbd> to open <kbd>esc</kbd> to close</div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
