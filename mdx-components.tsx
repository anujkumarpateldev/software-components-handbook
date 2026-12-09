import type { MDXComponents } from 'mdx/types';
import StepDiagram from '@/components/StepDiagram';
import { Callout, Incident, Level, ProsCons } from '@/components/Blocks';

// Components available in every MDX topic without importing them.
const components: MDXComponents = { StepDiagram, Callout, Incident, Level, ProsCons };

export function useMDXComponents(): MDXComponents {
  return components;
}
