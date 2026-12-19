# Atlas Docs

Public, static Next.js site for Atlas Cloud and the Agent SDK. Fumadocs compiles the pages. Atlas UI supplies the components and Shiki highlighting. Search runs in the browser with MiniSearch and a local Model2Vec model. No API credentials, database or search service are needed.

## Edit a guide

- **Cloud**: edit `content/cloud/<slug>.mdx`. Start with `title`, `description`, `task` and optional `keywords` in YAML frontmatter. The layout supplies the H1. Use `##` or `###` for linked sections. Link to `/cloud/<slug>` or `/sdk/<slug>`. Use `Steps` for a procedure and `Callout` for an important note.
- **Agent SDK**: edit the [SDK Markdown](../../packages/sdk/docs/README.md) directly. Each `.md` file is a guide. Use a single H1, relative Markdown links and fenced code with a language. For a new guide add its slug and discovery metadata to `src/sdk-labels.ts`. `README.md` is `/sdk`. Link complete runnable files from `packages/sdk/examples/`. The SDK smoke test installs the tarball and typechecks the examples.
- **Reference**: edit the SDK types and `packages/sdk/scripts/reference-prose*.ts`. `packDocs` builds one `docs/reference*.md` page per entry point from the public exports and copies the guides and examples. Both the website and npm use this step. Don't commit build output or keep a second copy of any guide here.

Add each new guide to `src/navigation.ts` once, with `index` first in each product. Use `topic` for a collapsible group and `label` for a shorter link title. This order also sets the previous and next links, sitemap and Markdown indexes. The sidebar and mobile Pages filter match page titles, labels, topics and sections, including closed topics. Use Search docs to search the contents of both products.

Link previews use the same title and description as the page. The build renders 1200 × 630 PNGs in `public/og/` and verifies the Open Graph and Twitter card tags in the static HTML. Edit `scripts/preview.tsx` for the shared design, not the generated images.

## Run and deploy

Use Bun at the workspace root to install dependencies. In `apps/docs`, use Node 24 (`.nvmrc`) for Next and `bun run dev`. The command prepares the Markdown and generated reference before starting Next. Restart it after editing guide sources. `bun test` runs the docs specs. `bun run build` writes `out/`, then verifies page links, section anchors, search, the sitemap and SDK Markdown parity. Local CI needs Node 22.15+ on the 22.x line or Node 24 for the Fumadocs loader.

The `docs` preview service builds and serves `out/` with clean URLs (`/cloud` serves `cloud.html`). On pushes to `main` that affect the docs, the `docs-build` job builds, verifies and deploys this directory to Cloudflare Workers Static Assets. No Worker script or Next.js server runs. The custom domain `docs.byatlas.io` is attached to `atlas-docs` in Cloudflare, separately from asset deployments.

To deploy manually after a verified build, run `bunx dotenvx run -f scripts/install-worker/.env.production.enc -- bun run --cwd apps/docs deploy` from the repository root with Node 24. This uses the existing release infrastructure's Cloudflare credentials only at deploy time.

Each page has a `.md` URL. `/llms.txt` lists the pages; `/llms-full.txt` contains the full guides. Use `/sdk/README.md` as the raw SDK index so relative links resolve. For a specific SDK version prefer the docs in `node_modules/@byatlas/agent-sdk/docs/`.
