import type { Metadata } from 'next';
import './globals.css';
import TopBar from '@/components/TopBar';
import Sidebar from '@/components/Sidebar';
import AiAssistantRouteSync from '@/components/AiAssistant';
import { getNav, getSearchIndex, getWrittenTopicIds } from '@/lib/catalog';
import { aiEnabled, aiTurnstileKey, aiWorkerUrl, basePath } from '@/lib/ai';

export const metadata: Metadata = {
  title: 'Components Handbook',
  description: 'Tech, internals and experience: interactive deep dives into the components software engineers use every day.',
};

// Applies the saved or system theme before first paint, to avoid a flash.
const themeScript = `try{var t=localStorage.getItem('sch-theme');if(!t)t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const nav = getNav();
  const written = getWrittenTopicIds();
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <TopBar index={getSearchIndex()} written={written} />
        <div className="shell">
          <Sidebar nav={nav} />
          <main className="content">{children}</main>
        </div>
        {aiEnabled && (
          <>
            <script
              src={`${basePath}/ai-assistant.js`}
              defer
              data-worker={aiWorkerUrl}
              data-content="main"
              data-title="none"
              data-name="Components Handbook AI"
              data-turnstile={aiTurnstileKey}
            />
            <AiAssistantRouteSync />
          </>
        )}
      </body>
    </html>
  );
}
