import Link from 'next/link';
import { getCatalog, getWrittenTopicIds } from '@/lib/catalog';

export default function Home() {
  const catalog = getCatalog();
  const written = new Set(getWrittenTopicIds());

  return (
    <div className="home">
      <section className="home-hero">
        <div className="eyebrow">Tech · Internals · Experience</div>
        <h1>Understand the components you build on</h1>
        <p>
          Every topic goes from the big picture down to the kernel and the hardware, then out into production:
          how real companies run it, which flavors exist, what breaks, and where the market is heading.
        </p>
      </section>
      {catalog.map((cat) => (
        <section key={cat.id} className="home-cat">
          <div className="home-cat-head">
            <span className="sb-bar" style={{ background: cat.color }} />
            <h2>{cat.name}</h2>
          </div>
          <p className="muted">{cat.description}</p>
          <div className="cards">
            {cat.topics.map((t) => {
              const body = (
                <>
                  <span className="card-top" style={{ background: cat.color }} />
                  <h3>{t.name}</h3>
                  <p>{t.summary}</p>
                  <span className="card-meta">
                    {written.has(t.id) ? <span style={{ color: cat.color }}>Read · {t.minutes ?? '–'} min →</span> : 'Coming soon'}
                  </span>
                </>
              );
              return written.has(t.id) ? (
                <Link key={t.id} href={`/topics/${t.id}/`} className="card">{body}</Link>
              ) : (
                <div key={t.id} className="card soon">{body}</div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
