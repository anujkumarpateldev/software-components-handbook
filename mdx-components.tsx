import type { MDXComponents } from 'mdx/types';
import StepDiagram from '@/components/StepDiagram';
import { Callout, CostBars, DeepDive, Incident, Level, ProsCons } from '@/components/Blocks';
import DiagramTabs from '@/components/DiagramTabs';

// Components available in every MDX topic without importing them.
const components: MDXComponents = { StepDiagram, DiagramTabs, Callout, CostBars, DeepDive, Incident, Level, ProsCons };

export function useMDXComponents(): MDXComponents {
  return components;
}
