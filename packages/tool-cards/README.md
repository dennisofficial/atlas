# @dltech/atlas-tool-cards

Atlas Cloud's styled tool-call cards. It draws the headless `@dltech/atlas-tool-view` parts with `@dltech/atlas-ui`, and its `src/` files are the sources of the shadcn registry items published at `docs.byatlas.io/r`. Cloud web, the registry and a consumer all render the same components.

## Owns

- The styled cards: `ToolCallCard`, `ToolCallLine`, `ToolEditCard`, `ToolOutput`, `ToolDiff` and `ToolGroupCard`.
- Cloud's formatter (`cloudCardFormatter`).
- The core diff-line to viewer-line mapping (`viewerLineOf`, `viewerLinesOf`).
- The registry build (`buildRegistry`) that turns these sources and the Atlas UI files into shadcn registry JSON.

## Does not own

- The view model, the headless parts and the default wording: `@dltech/atlas-tool-view`.
- The design system and the stock components: `@dltech/atlas-ui`.
- Cloud's transcript data: `apps/web`.
- Hosting the JSON: `apps/docs` calls `buildRegistry` and serves `public/r`.

## Entry points

| Import                              | Use it for                                                   |
| ----------------------------------- | ------------------------------------------------------------ |
| `@dltech/atlas-tool-cards`          | The cards, the Cloud formatter and the diff-line mapping.    |
| `@dltech/atlas-tool-cards/cloud`    | Only Cloud's formatter, without the card components.         |
| `@dltech/atlas-tool-cards/registry` | `buildRegistry({ outDir, baseUrl })` and the CLI (Bun only). |

## Capabilities

### Draw a call

- `ToolCallCard({ view, formatter?, onDecision?, defaultOpen?, open?, onOpenChange?, icon?, title?, description?, body?, outputText?, showOutput? })`: one call. Running shows the shimmer, a failed call opens by default, a call with a diff stays closed and shows its added and removed line counts (pass `defaultOpen` to open it), an approval renders the confirmation card and calls `onDecision`, and output, if any, opens under the trigger.
- `ToolCallLine({ view, formatter?, icon?, title?, description?, status?, defaultOpen?, onDecision? })`: the bare line, for a surface that wraps it in its own button.
- `ToolEditCard({ view, formatter?, defaultOpen?, onDecision?, icon?, title?, description?, status?, body? })`: an edit line with its diff under it.
- `ToolOutput({ view, text?, wrap? })`: the body in a `CodeBlock`; `text` replaces the view's lines.
- `ToolDiff({ view, label? })`: the highlighted inline diff of `view.detail.diff`.
- `ToolGroupCard({ views, formatter?, onDecision?, title?, duration?, running?, summary?, live?, failures?, hint?, defaultOpen?, children? })`: the work-summary shell over a run. Its default title is `formatter.sentence(views)` and its default summary is `formatter.measure(views)`.

### Wording

- `cloudCardFormatter`: `cloudFormatter` with `title` from `cloudCardTitle`, so a row reads `Running bun test` or `Failed to run bun test`. A call that an earlier open call holds back reads `Waiting to read src/a.ts`.
- `cloudCardTitle(view)`: the title alone.
- `viewerLineOf(line)`, `viewerLinesOf(diff)`: core diff lines as `DiffViewer` lines, with the elision text.

### Build the registry

- `buildRegistry({ outDir, baseUrl, stockBaseUrl })`: walks the imports from each item's entries, rewrites Atlas specifiers, writes `<name>.json` and `registry.json`, and validates both with the pinned `shadcn/schema`. `stockBaseUrl` makes the stock items absolute URLs instead of bare names, for a registry served without ui.shadcn.com. It returns the items and a map from each shipped path to its repo source.
- The CLI: `bun scripts/build-registry.ts --out <dir> --base-url <origin> [--stock-base <url>]`.

## Usage

```tsx
import { cloudCardFormatter, ToolCallCard } from '@dltech/atlas-tool-cards'
import type { ToolView } from '@dltech/atlas-tool-view'

export const Row = ({ view }: { view: ToolView }) => (
  <ToolCallCard view={view} formatter={cloudCardFormatter} />
)
```

## Rules

- Cloud imports the cards; the cards never import Cloud or `apps/web`.
- `packages/ui` never imports this package.
- The registry module uses Bun and the filesystem. Never import `/registry` in a client bundle.
- The registry JSON is generated. Never commit it.

## Check the registry in a real app

`bun run registry:smoke` builds the registry for `base-nova`, `radix-nova` and `base-nova-aliases`, installs them into the committed fixture apps under `scripts/fixtures/apps` with the pinned shadcn CLI, then typechecks and builds each one. It needs `packages/sdk` built first (`bun run --cwd packages/sdk build`). The stock shadcn payloads are committed under `scripts/fixtures/registry` and refreshed with `bun scripts/refresh-registry-fixtures.ts`.

The CLI asks ui.shadcn.com for the stock items, so `scripts/registry-smoke/redirect.cjs` preloads under Node and points those requests at the local fixture server. Any other host throws. CI runs it in the `check` job, after “build and smoke the sdk”.

## See also

- `packages/tool-cards/docs/wording-parity.md` for the Cloud wording comparison.
- `packages/sdk/docs/styled-cards.md` for the consumer guide.
