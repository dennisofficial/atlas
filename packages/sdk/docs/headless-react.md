# Guide: headless tool calls in React

A React tool row needs four things before it looks like anything: the open state, an id that joins the trigger to the content, `aria-expanded` and `aria-controls`, and an approval button that is disabled until there is an approval to answer. Each app writes them again, and the details rot: a row that unmounts its body breaks a screen reader, and a button without a label reads as "button".

The React parts are that behaviour, unstyled. This page builds one row, then lists every part and attribute, then shows styling and accessibility. It follows [headless tool calls](./headless.md), which explains the data and where it comes from.

Create `Calls.tsx` and append each TypeScript block in order.

## Draw a row

`useToolCalls` reads the messages. `ToolGroup.Root` provides the formatter and the decision handler, and `ToolCall.Root` owns one row. The trigger is a real `<button>` with `aria-expanded` and `aria-controls`; the content carries the matching id.

```tsx
import {
  ToolCall,
  ToolGroup,
  cloudFormatter,
  useToolCalls,
  type ToolDecision,
  type ToolFormatter,
  type ToolView,
} from '@byatlas/agent-sdk/tool-view/react'

const formatter: ToolFormatter = {
  ...cloudFormatter,
  title: (view) =>
    view.live ? `Running ${cloudFormatter.target(view)}` : cloudFormatter.title(view),
}

type CallsProps = {
  messages: readonly unknown[]
  onDecision: (decision: ToolDecision) => void
}

export function Calls({ messages, onDecision }: CallsProps) {
  const views = useToolCalls(messages)
  if (views.length === 0) return null

  return (
    <ToolGroup.Root views={views} formatter={formatter} onDecision={onDecision}>
      <ToolGroup.Summary className="tool-summary" />
      <div className="tool-list">
        {views.map((view) => (
          <ToolCall.Root key={view.callId} view={view}>
            <ToolCall.Trigger className="tool-row">
              <ToolCall.Title />
              <ToolCall.Target />
              <ToolCall.Stats />
              <ToolCall.Elapsed />
              <ToolCall.Status className="sr-only" />
            </ToolCall.Trigger>
            <ToolCall.Content className="tool-body">
              <ToolCall.Diff
                renderLine={(line) => <span data-line={line.kind}>{line.text}</span>}
              />
              <ToolCall.Output excerpt={20} />
              <ToolCall.Approval>
                <ToolCall.Approve />
                <ToolCall.Deny />
              </ToolCall.Approval>
            </ToolCall.Content>
          </ToolCall.Root>
        ))}
      </div>
    </ToolGroup.Root>
  )
}
```

`ToolCall.Status` draws the state as a word (`Running`, `Done`, `Failed`, `Denied`, `Waiting`). Keep it in the row for a screen reader and hide it visually with your own class, as `sr-only` does here. A sighted reader gets the state from colour and the stats.

## Control the open state

Without props a row owns its open state and starts closed. `defaultOpen` starts it open. To keep one row open at a time, pass `open` and `onOpenChange`.

```tsx
import { useState } from 'react'
import { ToolCall, type ToolView } from '@byatlas/agent-sdk/tool-view/react'

export function SelectedRow({ view }: { view: ToolView }) {
  const [open, setOpen] = useState(false)

  return (
    <ToolCall.Root view={view} open={open} onOpenChange={setOpen}>
      <ToolCall.Trigger>
        <ToolCall.Title />
        <ToolCall.Stats />
      </ToolCall.Trigger>
      <ToolCall.Content>
        <ToolCall.Diff />
        <ToolCall.Output excerpt={8} />
      </ToolCall.Content>
    </ToolCall.Root>
  )
}
```

Wrap several rows in a list that keeps one `callId` selected and pass `open={selected === view.callId}` to each.

## Use your own element with asChild

Every part that renders an element accepts `asChild`. It renders its child instead of its own element and merges its props onto it: the child keeps its element, its class names and its own handlers. The part's click handler runs first, so a row still toggles when your button has a handler of its own.

`CustomTrigger` below uses `asChild` with a `Button` of the consumer's design system. The same works for a shadcn `Button`, a Base UI trigger or a link-styled element. Keep the trigger a button: it carries `aria-expanded` and `aria-controls`, and the keyboard behaviour of a button.

```tsx
import type { ButtonHTMLAttributes } from 'react'
import { ToolCall, type ToolView } from '@byatlas/agent-sdk/tool-view/react'

function Button(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className="btn" {...props} />
}

export function CustomTrigger({ view }: { view: ToolView }) {
  return (
    <ToolCall.Root view={view}>
      <ToolCall.Trigger asChild>
        <Button aria-label={view.name}>
          <ToolCall.Title />
        </Button>
      </ToolCall.Trigger>
      <ToolCall.Content>
        <ToolCall.Output />
      </ToolCall.Content>
    </ToolCall.Root>
  )
}
```

## Answer an approval

`ToolCall.Approval` renders only while the view carries an approval, and its `data-approval-id` names it. `ToolCall.Approve` and `ToolCall.Deny` stay disabled without an approval. They report `{ approved, approval: { approvalId, callId, input, reason }, view }` to the `onDecision` of the call, or of the group when the call has none.

The input is the exact input the model proposed, not the shortened title. Show it before the person answers. The default labels are `Approve` and `Deny` from `DECISION_TEXT`; pass children or `aria-label` to translate.

```tsx
import { DECISION_TEXT } from '@byatlas/agent-sdk/tool-view/react'

export const labels = { approve: DECISION_TEXT.approve, deny: DECISION_TEXT.deny }
```

## The parts

| Part                                | Props                                                                         | Element and attributes                                                                                                                                            |
| ----------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ToolGroup.Root`                    | `views?`, `formatter?`, `onDecision?`                                         | `div[data-part=tool-group][data-count]`                                                                                                                           |
| `ToolGroup.Summary`                 | `asChild?`                                                                    | `div[data-part=group-summary]`, the formatter sentence                                                                                                            |
| `ToolGroup.Measure`                 | `asChild?`                                                                    | `div[data-part=group-measure]`, the formatter measure                                                                                                             |
| `ToolCall.Root`                     | `view`, `formatter?`, `open?`, `defaultOpen?`, `onOpenChange?`, `onDecision?` | `div[data-part=tool-call]`, plus `data-open`, `data-failed`, `data-elapsed`, `data-kind`, `data-state`, `data-tone`                                               |
| `ToolCall.Trigger`                  | `asChild?`, button props                                                      | `button[type=button][data-part=trigger]`, `aria-expanded`, `aria-controls`, `data-open`                                                                           |
| `ToolCall.Content`                  | `asChild?`                                                                    | `div[data-part=content]` with the id the trigger names, `hidden` while closed                                                                                     |
| `ToolCall.Title`                    | `asChild?`                                                                    | `span[data-part=title]`, the formatter title                                                                                                                      |
| `ToolCall.Target`                   | `asChild?`                                                                    | `span[data-part=target]`, the formatter target                                                                                                                    |
| `ToolCall.Status`                   | `asChild?`                                                                    | `span[data-part=status]`, the formatter state                                                                                                                     |
| `ToolCall.Stats`                    | `asChild?`                                                                    | `span[data-part=stats]`, the formatter stats                                                                                                                      |
| `ToolCall.Elapsed`                  | `asChild?`                                                                    | `span[data-part=elapsed]`, or nothing while the call is open                                                                                                      |
| `ToolCall.Diff`                     | `asChild?`, `renderLine?(line, hunk)`                                         | `div[data-part=diff][data-path][data-added][data-removed]`, then `[data-part=diff-hunk][data-heading]` and `[data-part=diff-line][data-line][data-old][data-new]` |
| `ToolCall.Output`                   | `asChild?`, `excerpt?`                                                        | `pre[data-part=output][data-lines]`, or nothing without lines                                                                                                     |
| `ToolCall.Approval`                 | `asChild?`                                                                    | `div[data-part=approval][data-approval-id]`, or nothing without an approval                                                                                       |
| `ToolCall.Approve`, `ToolCall.Deny` | `asChild?`, button props                                                      | `button[data-part=approve]` / `[data-part=deny]`, `aria-label`, `disabled` without an approval                                                                    |

Every part except the two group labels sets `data-kind`, `data-state` and `data-tone` from the view, so one CSS rule styles a state everywhere.

## Style it

The parts have no class names of their own. Style them with attributes, or add your own classes to any part.

```css
.tool-row {
  display: flex;
  width: 100%;
  gap: 0.5rem;
  align-items: center;
  padding: 0.5rem 0;
  text-align: left;
}

.tool-row[data-state="failed"] {
  color: var(--red-600);
}

.tool-call[data-open] .tool-body {
  display: block;
}

.tool-body {
  display: none;
  padding-bottom: 0.75rem;
}

[data-part="diff-line"][data-line="added"] {
  color: var(--green-700);
}

[data-part="diff-line"][data-line="removed"] {
  color: var(--red-700);
}
```

With Tailwind, the same attributes are variants: `data-[state=failed]:text-red-600`, `data-[tone=error]:border-red-200`, and `data-[part=diff-line]:font-mono`. With shadcn, pass `asChild` and your `Button` for the trigger and the approval actions, and put the row body in a `Card` or a `Collapsible` you already have. The parts own the state, so the styled component stays a thin wrapper.

## Accessibility

- The trigger is a `<button type="button">` with `aria-expanded` and `aria-controls`, and the content is the element with that id. It is `hidden` while closed, not unmounted, so the relation survives a render.
- `ToolCall.Status` gives the state as text. A colour-only state is not enough for a screen reader, and it is not enough in high contrast.
- `ToolCall.Approve` and `ToolCall.Deny` carry `aria-label` from `DECISION_TEXT` and are `disabled` until an approval exists, so they never promise an action the row cannot take.
- `ToolCall.Approval` names the approval in `data-approval-id`. Pair it with a heading or a live region of your own when the row appears during a turn.
- The diff and the output are plain text with line numbers in `data-old` and `data-new`. Do not replace them with a canvas; keep the text selectable.

## Check the result

Press Space on a focused trigger: the content opens and `aria-expanded` becomes `true`. Tab out and back: focus stays on the trigger. Render an `approval-requested` part: the approve and deny buttons are enabled, and clicking either reports the approval id and the exact input. Render a call without an approval: the same buttons are disabled and the approval block is absent. A failed call gets `data-state="failed"` on the row and on its trigger.

## See a working example

[`examples/headless-react.tsx`](../examples/headless-react.tsx) draws a group, a controlled row and an approval card with a formatter of its own.
