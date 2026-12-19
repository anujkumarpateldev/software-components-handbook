import { notFound } from 'next/navigation';
import { findTopic, getCatalog, getWrittenTopicIds } from '@/lib/catalog';
import TopicLayout from '@/components/TopicLayout';
import TopicArt from '@/components/TopicArt';
import { aiEnabled } from '@/lib/ai';

export const dynamicParams = false;

export function generateStaticParams() {
  return getWrittenTopicIds().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const found = findTopic(slug);
  return { title: found ? `${found.topic.name} · Components Handbook` : 'Topic' };
}

function formatDate(d?: string) {
  if (!d) return undefined;
  return new Date(d).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
}

export default async function TopicPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const found = findTopic(slug);
  if (!found) notFound();
  const { topic, category, index, total } = found;
  const mod = await import(`@/content/topics/${slug}.mdx`);
  const Content = mod.default;
  const tagline: string = mod.tagline ?? topic.summary;

  const written = getWrittenTopicIds();
  const order = getCatalog().flatMap((c) => c.topics).filter((t) => written.includes(t.id));
  const next = order[order.findIndex((t) => t.id === slug) + 1];

  const hero = (
    <header className="topic-hero" style={{ background: `linear-gradient(120deg, ${category.color}, color-mix(in srgb, ${category.color} 55%, #f5a623))` }}>
      <div className="th-crumb">{category.name} · Topic {index} of {total}</div>
      <h1>{topic.name}</h1>
      <p>{tagline}</p>
      <div className="th-meta">
        {topic.minutes && <span>{topic.minutes} min read</span>}
        <span>Beginner → Expert</span>
        {topic.updated && <span>Updated {formatDate(topic.updated)}</span>}
        {aiEnabled && (
          <button type="button" className="ai-hero-btn" data-ai-explain title="Explain this topic with AI. You can also highlight any text and ask about it.">
            <span aria-hidden="true">✨</span> Explain with AI
          </button>
        )}
      </div>
      <TopicArt category={category.id} />
    </header>
  );

  return (
    <TopicLayout topicId={slug} color={category.color} minutes={topic.minutes} hero={hero} next={next && { id: next.id, name: next.name }}>
      <Content />
    </TopicLayout>
  );
}
