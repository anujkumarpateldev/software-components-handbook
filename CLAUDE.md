# Working on the Software Components Handbook

## Workflow
- One topic per pull request, on a branch named `topic/<topic-id>`.
- The owner reviews and merges each PR. After a merge, do not start a new topic until the owner says which one to do next.
- App or template changes that are not part of a topic also go through a PR.

## Writing a topic
- Copy `content/topics/_template.mdx` to `content/topics/<id>.mdx` and keep every section in order.
  Topics in the Concepts category use `content/topics/_concept-template.mdx` instead: it adds
  "Build it yourself" (runnable code in `scripts/experiments/<id>/`) and "Who uses it and how" (4 to 6 real technologies).
  Section headings drive the Tech / Internals / Experience grouping, so keep their names.
- Update the topic in `content/catalog.yaml`: `status: drafting`, `minutes`, `updated`.
- Audience: software engineers from beginner to expert. Go from the big picture down to OS and hardware,
  then out to production, vendors, incidents, market and future.
- Every topic has an "In Java" section when Java applies: JDK classes and libraries, heap vs direct
  memory, threads, GC, JDK version history, flags, and limits compared to native implementations.
- Every topic has at least one "Advanced deep dive" (`<DeepDive>`), with `<DiagramTabs>` and real numbers
  (`<CostBars>`) where possible.
- Use real incidents and cite sources in References. Verify anything time-sensitive (versions, market
  share, defaults) against current sources. Prefer measured numbers and say how they were measured.

## Checks before opening a PR
- `npm run build` passes.
- Open the topic in a browser: diagrams step through, depth tabs work, search finds the new sections.
