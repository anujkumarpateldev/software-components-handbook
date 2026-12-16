import { TomcatAnatomy, TomcatTimeline } from '@/components/figures/TomcatInternals';
import { NginxAnatomy, NginxTimeline } from '@/components/figures/NginxInternals';
import { ApiGatewayAnatomy, ApiGatewayTimeline } from '@/components/figures/ApiGatewayInternals';
import { RedisAnatomy, RedisTimeline } from '@/components/figures/RedisInternals';
import { RabbitMQAnatomy, RabbitMQTimeline } from '@/components/figures/RabbitMQInternals';

// Design preview for the "how it works inside" figures. Not linked from navigation.
export const metadata = { title: 'Component internals figures · Components Handbook' };

export default function ComponentInternalsPreview() {
  return (
    <div className="prose" style={{ maxWidth: 1360, margin: '0 auto', padding: '24px 20px 80px' }}>
      <h1>Component internals figures</h1>
      <h2 id="sample-1">Sample 1: anatomy</h2>
      <TomcatAnatomy />
      <h2 id="sample-2">Sample 2: thread timeline</h2>
      <TomcatTimeline />
      <h2 id="nginx">Nginx</h2>
      <NginxAnatomy />
      <NginxTimeline />
      <h2 id="api-gateway">API gateway</h2>
      <ApiGatewayAnatomy />
      <ApiGatewayTimeline />
      <h2 id="redis">Redis</h2>
      <RedisAnatomy />
      <RedisTimeline />
      <h2 id="rabbitmq">RabbitMQ</h2>
      <RabbitMQAnatomy />
      <RabbitMQTimeline />
    </div>
  );
}
