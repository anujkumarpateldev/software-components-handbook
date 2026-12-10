import type { MDXComponents } from 'mdx/types';
import StepDiagram from '@/components/StepDiagram';
import { Callout, CostBars, DeepDive, Incident, Level, ProsCons } from '@/components/Blocks';
import DiagramTabs from '@/components/DiagramTabs';
import SystemMap from '@/components/SystemMap';
import { TomcatAnatomy, TomcatTimeline } from '@/components/figures/TomcatInternals';
import { NginxAnatomy, NginxTimeline } from '@/components/figures/NginxInternals';
import { ApiGatewayAnatomy, ApiGatewayTimeline } from '@/components/figures/ApiGatewayInternals';

// Components available in every MDX topic without importing them.
const components: MDXComponents = {
  StepDiagram, DiagramTabs, Callout, CostBars, DeepDive, Incident, Level, ProsCons, SystemMap,
  TomcatAnatomy, TomcatTimeline, NginxAnatomy, NginxTimeline,
  ApiGatewayAnatomy, ApiGatewayTimeline,
};

export function useMDXComponents(): MDXComponents {
  return components;
}
