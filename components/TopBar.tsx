'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { SearchEntry } from '@/lib/catalog';
import { useCompleted } from '@/lib/progress';
import Search from './Search';

export default function TopBar({ index, written }: { index: SearchEntry[]; written: string[] }) {
  const { completed } = useCompleted();
  const done = completed.filter((id) => written.includes(id)).length;
  const pct = written.length ? done / written.length : 0;
  const [dark, setDark] = useState(false);
  const [read, setRead] = useState(0);
  const pathname = usePathname();

  useEffect(() => setDark(document.documentElement.dataset.theme === 'dark'), []);
  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setRead(max > 0 ? Math.min(1, window.scrollY / max) : 0);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [pathname]);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.dataset.theme = next ? 'dark' : 'light';
    localStorage.setItem('sch-theme', next ? 'dark' : 'light');
  };

  return (
    <header className="topbar">
      <Link href="/" className="logo">
        <span className="logo-mark" />
        Components Handbook
      </Link>
      <Search index={index} written={written} />
      <div className="tb-right">
        <span className="tb-progress" title="Topics you've completed">
          {done} / {written.length} topics
          <span className="ring" style={{ background: `conic-gradient(var(--good) ${pct * 360}deg, var(--line) 0)` }}><span /></span>
        </span>
        <button className="tb-btn" onClick={toggleTheme} aria-label="Toggle dark mode">
          {dark ? '☀ Light' : '◐ Dark'}
        </button>
      </div>
      {pathname.includes('/topics/') && <div className="read-bar" style={{ width: `${read * 100}%` }} />}
    </header>
  );
}
