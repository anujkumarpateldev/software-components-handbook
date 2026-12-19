'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

/**
 * The chat widget (public/ai-assistant.js, copied unchanged from the ai-assistant-kit)
 * keeps one conversation per page and was written for full page loads. This app moves
 * between topics without reloading, so after each client-side navigation we point the
 * widget at the new page's saved conversation, as a fresh load would.
 */
type Widget = HTMLElement & {
  log?: HTMLElement;
  busy?: boolean;
  storageKey?: string;
  messages?: unknown[];
  emptyNote?: () => Node;
  setSelection?: (text: string) => void;
  restore?: () => void;
};

export default function AiAssistantRouteSync() {
  const pathname = usePathname();
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const el = document.querySelector('ai-page-assistant') as Widget | null;
    if (!el?.log || el.busy || !el.emptyNote || !el.setSelection || !el.restore) return;
    el.storageKey = `ai-assistant-chat:${location.pathname}`;
    el.messages = [];
    el.log.replaceChildren(el.emptyNote());
    el.setSelection('');
    el.restore();
  }, [pathname]);

  return null;
}
