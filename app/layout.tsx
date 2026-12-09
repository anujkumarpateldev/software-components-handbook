import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = {
  title: 'Software Components Handbook',
  description: 'Tech, internals and experience: interactive deep dives into the components software engineers use every day.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <Link href="/" className="brand">Software Components Handbook</Link>
          <span className="tagline">Tech · Internals · Experience</span>
        </header>
        <main>{children}</main>
        <footer className="site-footer">Built in the open. Contributions welcome.</footer>
      </body>
    </html>
  );
}
