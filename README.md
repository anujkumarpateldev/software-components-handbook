# Software Components Handbook

An interactive guide to the components every software engineer works with:
TLS, HTTP, load balancers, Nginx, Tomcat, Redis, Kafka, S3, EC2, CDNs and more.

Every topic goes from the big picture down to the kernel and hardware, then out
into production. Three pillars make it different:

- **Tech**: what it is, architecture, and how it works.
- **Internals**: system, OS and hardware level detail, with interactive
  step-by-step diagrams that zoom from "big picture" to "hardware".
- **Experience**: how it runs in production, vendor flavors from different
  companies, real incidents, the market today, and where it is heading.

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # static site in ./out
```

## Project layout

| Path | What it is |
|---|---|
| `content/catalog.yaml` | Every category and topic. Add new topics here first. |
| `content/topics/<id>.mdx` | One file per topic. Only topics with a file get a page. |
| `content/topics/_template.mdx` | The section template every component topic follows. |
| `content/topics/_concept-template.mdx` | The section template for topics in the Concepts category (event loop, zero-copy, ...). |
| `components/StepDiagram.tsx` | Interactive step-through sequence diagram with depth levels. |
| `components/Sidebar.tsx`, `TopBar.tsx`, `Search.tsx` | App shell: topic sidebar with progress, ⌘K search, dark mode. |
| `components/TopicLayout.tsx` | Topic banner, Tech / Internals / Experience progress cards, outline, mark as complete. |
| `components/Blocks.tsx` | `Callout`, `Level`, `Incident`, `ProsCons` blocks for MDX. |
| `app/` | Next.js pages (home + topic page). |
| `.github/workflows/deploy.yml` | Builds and deploys to GitHub Pages on every push to `main`. |
| `public/ai-assistant.js` | AI assistant chat widget, copied unchanged from the [ai-assistant-kit](https://github.com/anujkumarpateldev/dsa-handbook/tree/main/ai-assistant-kit). |
| `ai-worker/worker.js` | Cloudflare Worker that answers the assistant's questions. Only its CONFIG block differs from the kit. |

## Adding a topic

1. Add the topic to `content/catalog.yaml` with `status: drafting`, `minutes` and `updated`.
2. Copy `content/topics/_template.mdx` (or `_concept-template.mdx` for a Concepts topic) to `content/topics/<id>.mdx` and fill in every section.
3. Use `<StepDiagram>` for the core flow, `<Incident>` for real outages, `<ProsCons>` for trade-offs.
4. Set `status: published` when it is reviewed.

## Reader progress

Completed topics and the theme choice are stored in the reader's browser (localStorage). No accounts or backend.

## AI assistant

Every topic has an **Explain with AI** button in its banner, an **Explain selection** button when you highlight text, and a floating **Ask AI** chat that answers with the current page as context. It comes from the [ai-assistant-kit](https://github.com/anujkumarpateldev/dsa-handbook/tree/main/ai-assistant-kit).

- The browser only sends the page path and the question to the Cloudflare Worker in `ai-worker/worker.js`. The Worker downloads the published page itself, reads the text inside `<main>`, and calls DeepSeek with a fixed prompt. The DeepSeek key exists only as the Worker secret `DEEPSEEK_API_KEY`.
- The deploy workflow passes the repository **variables** `AI_WORKER_URL` and optional `TURNSTILE_SITE_KEY` to the build as `NEXT_PUBLIC_AI_WORKER_URL` and `NEXT_PUBLIC_TURNSTILE_SITE_KEY`. When `AI_WORKER_URL` is empty, the assistant is left out of the build.
- The Worker's settings must match this site: `ALLOWED_ORIGINS` and `SITE_ORIGIN` = `https://anujkumarpateldev.github.io`, `SITE_BASE_PATH` = `/software-components-handbook/`, `CONTENT_SELECTOR` = `main`. They are filled in `ai-worker/worker.js`; dashboard Text variables with the same names override them.
- To try it locally: add `http://localhost:3000` to the Worker's `ALLOWED_ORIGINS`, then run `PAGES_BASE_PATH=/software-components-handbook NEXT_PUBLIC_AI_WORKER_URL=https://<worker>.workers.dev npm run dev` and open `http://localhost:3000/software-components-handbook/`. The Worker still reads page text from the published site, so it only answers about pages that are already deployed.
- To update: copy the new `ai-assistant.js` from the kit into `public/`, and paste the new `worker.js` into the Worker, keeping the CONFIG values.
