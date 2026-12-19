/**
 * AI assistant settings, read at build time.
 * GitHub Actions passes the repository variables AI_WORKER_URL and TURNSTILE_SITE_KEY
 * (see .github/workflows/deploy.yml). Both are public. The AI provider key lives only
 * in the Cloudflare Worker (ai-worker/worker.js), never here.
 * With no Worker URL the assistant is left out of the build entirely.
 */
export const aiWorkerUrl = (process.env.NEXT_PUBLIC_AI_WORKER_URL || '').trim().replace(/\/$/, '');
export const aiTurnstileKey = (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '').trim();
export const aiEnabled = aiWorkerUrl.startsWith('https://') || aiWorkerUrl.startsWith('http://localhost');
export const basePath = process.env.PAGES_BASE_PATH || '';
