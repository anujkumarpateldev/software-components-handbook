import SystemMap from '@/components/SystemMap';

// Design preview for the "where it sits" templates. Not linked from navigation.
export const metadata = { title: 'System map templates · Components Handbook' };

const nginxRole = {
  title: 'Nginx in ShopNow',
  points: [
    'Terminates TLS for api.shop.com and serves the static checkout assets',
    'Buffers slow mobile uploads so Tomcat threads are never held by the network',
    'Runs as 2 replicas behind the cloud L4 load balancer, one per availability zone',
  ],
};

export default function SystemMapPreview() {
  return (
    <div className="prose" style={{ maxWidth: 1060, margin: '0 auto', padding: '24px 20px 80px' }}>
      <h1>System map templates</h1>
      <h2 id="template-a">Template A: request flow</h2>
      <SystemMap variant="flow" highlight={['nginx']} title="Nginx in a real system" role={nginxRole} />
      <h2 id="template-b">Template B: layered architecture</h2>
      <SystemMap variant="stack" highlight={['nginx']} title="Nginx in a real system" role={nginxRole} />
      <h2 id="other-highlights">Same templates, other topics</h2>
      <SystemMap variant="flow" highlight={['gateway']} title="API gateway in a real system" />
      <SystemMap variant="stack" highlight={['orders', 'users', 'payments']} title="Tomcat in a real system" />
    </div>
  );
}
