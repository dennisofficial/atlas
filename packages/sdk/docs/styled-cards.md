# Styled cards (shadcn registry)

Install Atlas Cloud's tool-call cards into your own app with the shadcn CLI. The cards are the same components Atlas Cloud draws, built on the headless parts in `@byatlas/agent-sdk/tool-view/react`. You get the styles as copied source files, so you can change them.

## Install

Tailwind CSS version 4 is required, because the cards use its theme variables and utilities. Your global CSS keeps the `@import "shadcn/tailwind.css"` line that `shadcn init` writes: the running shimmer and the other small utilities live there, not in the cards.

The cards install with the shadcn CLI 4.24.1 and newer. Works in both shadcn bases: Base UI (`base-nova`) and Radix (`radix-nova`). Nothing is different between them.

Add the Atlas namespace to `components.json`:

```json
{
  "registries": {
    "@atlas": "https://docs.byatlas.io/r/{name}.json"
  }
}
```

Then install a card by its URL, or by namespace when the file above is present:

```bash
npx shadcn@latest add https://docs.byatlas.io/r/tool-call.json
npx shadcn@latest add @atlas/tool-call
```

Both commands install the item and its Atlas dependencies. The Tool Group card is the usual whole-row entry point:

```bash
npx shadcn@latest add @atlas/tool-group
```

## What each item installs

| Item         | Files                                                                                                          | Use it for                                    |
| ------------ | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| tool-call    | `components/atlas/tool-call.tsx`, `tool-call-line.tsx`, `call-line.tsx`, `kinds.tsx`, `lib/atlas/call-kind.ts` | One tool call, in every state.                |
| tool-group   | `components/atlas/tool-group.tsx`, `work-summary.tsx`                                                          | A rounded work summary around a run of calls. |
| tool-diff    | `components/atlas/tool-diff.tsx`, `lib/atlas/diff-lines.ts`                                                    | The edit body of a call.                      |
| tool-output  | `components/atlas/tool-output.tsx`                                                                             | The output body of a call.                    |
| step         | `components/atlas/step.tsx`, `step-line.tsx`                                                                   | The collapsible line the group uses.          |
| confirmation | `components/atlas/confirmation.tsx`                                                                            | The approval card.                            |
| diff-viewer  | `components/atlas/diff-viewer.tsx`, `diff-highlight.ts`, `lib/atlas/diff-sides.ts`, `language-of-path.ts`      | The highlighted diff.                         |
| atlas-theme  | no files, only variables                                                                                       | The soft graphite palette.                    |

Every item also adds the `cssVars` its files need. The stock items it depends on (`trace`, `code-block`, `item`, `kbd`, `button` and `use-highlighted-code`) are installed by the CLI, together with their own dependencies (`collapsible` for trace, `separator` for item). These come from ui.shadcn.com, for the style in your `components.json`.

## Draw a card

Build a `ToolView` with the view model, then pass it to a card. This block is a client component.

```tsx
'use client'

import { ToolCallCard } from '@/components/atlas/tool-call'
import type { ToolView } from '@byatlas/agent-sdk/tool-view'

export function Row({ view }: { view: ToolView }) {
  return (
    <ToolCallCard
      view={view}
      onDecision={(decision) => {
        console.log(decision.approved, decision.approval.approvalId)
      }}
    />
  )
}
```

The card picks the state from the view. A failed call opens by default. An edit stays closed and shows how many lines it added and removed; click it to read the diff, or pass `defaultOpen` to start it open. An approval shows the confirmation card with Approve and Deny, and `onDecision` receives the exact approval the view holds.

Every card file starts with `'use client'`. Render the cards from a server component; keep your formatter and your `onDecision` handler inside a client component, because functions cannot cross the server-to-client boundary.

Draw a run of calls with the group card. It keeps the open state, the failure count and the disclosure.

```tsx
'use client'

import { ToolCallCard } from '@/components/atlas/tool-call'
import { ToolGroupCard } from '@/components/atlas/tool-group'
import type { ToolView } from '@byatlas/agent-sdk/tool-view'

export function Run({ views }: { views: ToolView[] }) {
  const failures = views.filter((view) => view.failed).length
  return (
    <ToolGroupCard views={views} failures={failures} duration="2m">
      {views.map((view) => (
        <ToolCallCard key={view.callId} view={view} />
      ))}
    </ToolGroupCard>
  )
}
```

The group defaults its title to the formatter's sentence and its summary to the formatter's measure. Pass `title`, `summary`, `live` or `hint` to use your own words.

## Change the wording

The cards use `cloudFormatter` by default. Pass any `ToolFormatter` to `formatter` when you want different strings. The formatter owns the title, the target, the stats, the state word and a group's sentence.

```tsx
'use client'

import { ToolCallCard } from '@/components/atlas/tool-call'
import type { ToolView } from '@byatlas/agent-sdk/tool-view'
import { cloudFormatter, type ToolFormatter } from '@byatlas/agent-sdk/tool-view/react'

const shortFormatter: ToolFormatter = {
  ...cloudFormatter,
  title: (view: ToolView) => (view.kind === 'shell' ? 'Command' : cloudFormatter.title(view)),
}

export function Row({ view }: { view: ToolView }) {
  return <ToolCallCard view={view} formatter={shortFormatter} />
}
```

A formatter is a function. It cannot cross the server-to-client boundary, so define it inside a client component, as above.

Use the props for what a formatter cannot express: `icon` for an MCP or family mark, `title` for a two-colour title, and `outputText` for text your own renderer clipped.

## Theme

Each card item installs the extra variables it uses: `diff-add`, `diff-remove`, `diff-band`, `diff-word`, `diff-gutter` and the `syntax-*` set. They are written to `:root` and `.dark` in your global CSS. The values come from the Atlas palette, so the cards keep the soft graphite look out of the box.

Install the full palette when you want the whole look, not only the diff colours:

```bash
npx shadcn@latest add @atlas/atlas-theme
```

Each item writes both colour sets: the Atlas light values to `:root` and the Atlas dark values to `.dark`, the same way a stock shadcn theme works. Atlas itself is dark by default, so a page without `.dark` shows the light diff colours. Add `.dark` to `<html>` to get the Atlas look.

The cards read these utilities from the variables, so Tailwind generates them:

```css
.bg-diff-add {
  background-color: var(--diff-add);
}
```

## Customise and update

The files are yours after they install. Edit `components/atlas/tool-call.tsx` to change the layout, or wrap a card in your own component. The parts take `asChild` where a headless part does, so you can render your own element.

Run the same `add` command to update. The CLI asks before it overwrites a changed file.

```bash
npx shadcn@latest add @atlas/tool-call --diff
npx shadcn@latest add @atlas/tool-call --overwrite
```

## Base UI and Radix

The cards work with both shadcn bases, `base-nova` (Base UI) and `radix-nova` (Radix). They install the stock `trace`, `collapsible`, `code-block`, `button`, `item`, `separator`, `kbd` and `use-highlighted-code` for the style you use. The step and the confirmation card use only props that both styles provide, and an approval calls the headless decision instead of a stock button. Pick the style in `components.json` before you install; the files the CLI installs depend on it.

## Check

Run your typecheck and open the page. A failed call opens, a running call shimmers, an approval answers, and an edit shows its diff when you click it. If a class is missing, confirm that Tailwind v4 is installed and that the diff variables reached your global CSS.
