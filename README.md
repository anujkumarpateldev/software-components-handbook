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

## Adding a topic

1. Add the topic to `content/catalog.yaml` with `status: drafting`, `minutes` and `updated`.
2. Copy `content/topics/_template.mdx` (or `_concept-template.mdx` for a Concepts topic) to `content/topics/<id>.mdx` and fill in every section.
3. Use `<StepDiagram>` for the core flow, `<Incident>` for real outages, `<ProsCons>` for trade-offs.
4. Set `status: published` when it is reviewed.

## Reader progress

Completed topics and the theme choice are stored in the reader's browser (localStorage). No accounts or backend.
