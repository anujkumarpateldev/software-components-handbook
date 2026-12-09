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
}

export interface Category {
  id: string;
  name: string;
  description: string;
  topics: Topic[];
}

const CONTENT_DIR = path.join(process.cwd(), 'content');

export function getCatalog(): Category[] {
  const raw = fs.readFileSync(path.join(CONTENT_DIR, 'catalog.yaml'), 'utf8');
  const data = yaml.load(raw) as { categories: Category[] };
  return data.categories;
}

/** Topic ids that have an MDX page written in content/topics/<id>.mdx */
export function getWrittenTopicIds(): string[] {
  return fs
    .readdirSync(path.join(CONTENT_DIR, 'topics'))
    .filter((f) => f.endsWith('.mdx') && !f.startsWith('_'))
    .map((f) => f.replace(/\.mdx$/, ''));
}

export function findTopic(id: string): { topic: Topic; category: Category } | undefined {
  for (const category of getCatalog()) {
    const topic = category.topics.find((t) => t.id === id);
    if (topic) return { topic, category };
  }
  return undefined;
}
