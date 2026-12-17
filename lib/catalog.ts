import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

export type TopicStatus = 'planned' | 'drafting' | 'published';

export interface Topic {
  id: string;
  name: string;
  summary: string;
  status: TopicStatus;
  wave: number;
  minutes?: number;
  updated?: string;
}

export interface Category {
  id: string;
  name: string;
  short: string;
  color: string;
  description: string;
  topics: Topic[];
}

/** Serializable shape passed to client components. */
export interface NavCategory {
  id: string;
  name: string;
  short: string;
  color: string;
  topics: { id: string; name: string; written: boolean }[];
}

export interface SearchEntry {
  topicId: string;
  topicName: string;
  category: string;
  color: string;
  heading?: string;
  anchor?: string;
  text: string;
}

const CONTENT_DIR = path.join(process.cwd(), 'content');

export function getCatalog(): Category[] {
  const raw = fs.readFileSync(path.join(CONTENT_DIR, 'catalog.yaml'), 'utf8');
  const data = yaml.load(raw) as { categories: Category[] };
  return data.categories.map((c) => ({
    ...c,
    topics: c.topics.map((t) => ({ ...t, updated: t.updated ? ((t.updated as unknown) instanceof Date ? (t.updated as unknown as Date).toISOString() : String(t.updated)).slice(0, 10) : undefined })),
  }));
}

/** Topic ids that have an MDX page written in content/topics/<id>.mdx */
export function getWrittenTopicIds(): string[] {
  return fs
    .readdirSync(path.join(CONTENT_DIR, 'topics'))
    .filter((f) => f.endsWith('.mdx') && !f.startsWith('_'))
    .map((f) => f.replace(/\.mdx$/, ''));
}

export function findTopic(id: string): { topic: Topic; category: Category; index: number; total: number } | undefined {
  const written = new Set(getWrittenTopicIds());
  const all = getCatalog().flatMap((c) => c.topics.filter((t) => t.wave === 1 || written.has(t.id)).map((t) => ({ t, c })));
  const index = all.findIndex(({ t }) => t.id === id);
  if (index < 0) return undefined;
  return { topic: all[index].t, category: all[index].c, index: index + 1, total: all.length };
}

export function getNav(): NavCategory[] {
  const written = new Set(getWrittenTopicIds());
  return getCatalog().map((c) => ({
    id: c.id,
    name: c.name,
    short: c.short,
    color: c.color,
    topics: c.topics.map((t) => ({ id: t.id, name: t.name, written: written.has(t.id) })),
  }));
}

/** Same algorithm as github-slugger (used by rehype-slug) for simple headings. */
function slugify(s: string) {
  return s
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

export function getSearchIndex(): SearchEntry[] {
  const written = new Set(getWrittenTopicIds());
  const entries: SearchEntry[] = [];
  for (const c of getCatalog()) {
    for (const t of c.topics) {
      entries.push({ topicId: t.id, topicName: t.name, category: c.short, color: c.color, text: t.summary });
      if (!written.has(t.id)) continue;
      const src = fs.readFileSync(path.join(CONTENT_DIR, 'topics', `${t.id}.mdx`), 'utf8');
      const parts = src.split(/^##+ /m).slice(1);
      for (const part of parts) {
        const [first, ...rest] = part.split('\n');
        const heading = first.replace(/<[^>]+>/g, '').trim();
        const body = rest
          .join(' ')
          .replace(/<[^>]*>/g, ' ')
          .replace(/[`*|>#{}\[\]()]/g, ' ') // keep "_" so names like epoll_ctl stay searchable
          .replace(/\s+/g, ' ')
          .trim();
        entries.push({ topicId: t.id, topicName: t.name, category: c.short, color: c.color, heading, anchor: slugify(heading), text: body });
      }
    }
  }
  return entries;
}
