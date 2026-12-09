import Link from 'next/link';
import { getCatalog, getWrittenTopicIds } from '@/lib/catalog';

export default function Home() {
  const catalog = getCatalog();
  const written = new Set(getWrittenTopicIds());

  return (
    <>
      <section className="hero">
        <h1>Understand the components you build on</h1>
        <p>
          Every topic goes from the big picture down to the kernel and the hardware, then out into
          production: how real companies run it, which flavors exist, what breaks, and where the market is heading.
        </p>
      </section>
      {catalog.map((cat) => (
        <section key={cat.id} className="category">
          <h2>{cat.name}</h2>
          <p className="muted">{cat.description}</p>
          <div className="cards">
            {cat.topics.map((t) =>
              written.has(t.id) ? (
                <Link key={t.id} href={`/topics/${t.id}/`} className="card">
                  <h3>{t.name}</h3>
                  <p>{t.summary}</p>
                  <span className={`badge badge-${t.status}`}>{t.status}</span>
                </Link>
              ) : (
                <div key={t.id} className="card card-soon">
                  <h3>{t.name}</h3>
                  <p>{t.summary}</p>
                  <span className="badge">coming soon</span>
                </div>
              ),
            )}
          </div>
        </section>
      ))}
    </>
  );
}
