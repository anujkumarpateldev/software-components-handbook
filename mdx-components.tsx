import type { MDXComponents } from 'mdx/types';
import StepDiagram from '@/components/StepDiagram';
import { Callout, CostBars, DeepDive, Incident, Level, ProsCons, UsedBy } from '@/components/Blocks';
import DiagramTabs from '@/components/DiagramTabs';
import SystemMap from '@/components/SystemMap';
import { TomcatAnatomy, TomcatTimeline } from '@/components/figures/TomcatInternals';
import { NginxAnatomy, NginxTimeline } from '@/components/figures/NginxInternals';
import { ApiGatewayAnatomy, ApiGatewayTimeline } from '@/components/figures/ApiGatewayInternals';
import { RedisAnatomy, RedisTimeline } from '@/components/figures/RedisInternals';
import { RabbitMQAnatomy, RabbitMQTimeline } from '@/components/figures/RabbitMQInternals';

// Components available in every MDX topic without importing them.
const components: MDXComponents = {
  StepDiagram, DiagramTabs, Callout, CostBars, DeepDive, Incident, Level, ProsCons, SystemMap, UsedBy,
  TomcatAnatomy, TomcatTimeline, NginxAnatomy, NginxTimeline,
  ApiGatewayAnatomy, ApiGatewayTimeline, RedisAnatomy, RedisTimeline, RabbitMQAnatomy, RabbitMQTimeline,
};

export function useMDXComponents(): MDXComponents {
  return components;
}
