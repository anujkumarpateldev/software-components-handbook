import path from 'node:path';
import createMDX from '@next/mdx';

// When deployed to GitHub Pages the site lives under /<repo-name>.
const basePath = process.env.PAGES_BASE_PATH || '';

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  basePath,
  images: { unoptimized: true },
  pageExtensions: ['ts', 'tsx', 'md', 'mdx'],
  trailingSlash: true,
};

const withMDX = createMDX({
  options: {
    remarkPlugins: ['remark-gfm'],
    rehypePlugins: ['rehype-slug', path.join(process.cwd(), 'lib/rehype-trim-ids.mjs')],
  },
});

export default withMDX(nextConfig);
