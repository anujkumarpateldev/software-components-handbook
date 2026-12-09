import Link from 'next/link';
import { notFound } from 'next/navigation';
import { findTopic, getWrittenTopicIds } from '@/lib/catalog';

export const dynamicParams = false;

export function generateStaticParams() {
  return getWrittenTopicIds().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const found = findTopic(slug);
  return { title: found ? `${found.topic.name} · Software Components Handbook` : 'Topic' };
}

export default async function TopicPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const found = findTopic(slug);
  if (!found) notFound();
  const { default: Content } = await import(`@/content/topics/${slug}.mdx`);

  return (
    <article className="topic">
      <nav className="crumbs">
        <Link href="/">Home</Link> / <span>{found.category.name}</span>
      </nav>
      <Content />
    </article>
  );
}
