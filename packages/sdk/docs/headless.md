# Guide: headless tool calls

A tool row carries more state than it shows. It is running, then done, or failed with an exit code. It is open or closed, it may hold a diff or a terminal excerpt, and it may wait for an approval. Every app that draws one rebuilds that state from AI SDK parts, wires a button to an id, and writes its own words. The same work is repeated in each app, and it drifts.

The SDK ships the same layer Atlas Cloud uses, split so that you supply the design and nothing else. Use the view model in any renderer, or the React and React Native parts for the state and the accessibility.

## What headless means

Headless here means data and behaviour, with no styles and no wording.
- **Data:** `ToolView`, one plain object per call. It holds the kind, the state and tone, a typed target and measure, the detail, the elapsed time and the approval. See [the view model](./tool-view.md).
- **Behaviour:** open state, a trigger wired to its content, approval buttons and their disabled state, and diff and output rendering.
- **No wording:** every sentence comes from a `ToolFormatter`. The default is `cloudFormatter`, and a consumer can replace all of it or one function.

The parts render no class names and no colours. They set `data-part`, `data-kind`, `data-state`, `data-tone` and `data-open` on the web, so your CSS decides everything else. The React Native parts set `testID` and the accessibility role and state.

## Install

```sh
npm i @byatlas/agent-sdk
```

Then install the renderer you use. React and React Native are optional peers, so the core install stays small.

```sh
npm i react@19
```

```sh
npm i react-native@0.88
```

## Choose an entry point

| Import                                      | Use it for                                                                                |
| ------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `@byatlas/agent-sdk/tool-view`              | The pure view model, segments, summary and formatters. Any renderer, a server or the TUI. |
| `@byatlas/agent-sdk/tool-view/react`        | React parts and `useToolCalls` for the web.                                               |
| `@byatlas/agent-sdk/tool-view/react-native` | React Native parts and `useToolCalls` for iOS and Android.                                |
| `@byatlas/agent-sdk/tool-parts`             | The guards, titles and diff parser the headless layer builds on.                          |

If you want the look without writing the styles, install the [styled cards](./styled-cards.md) that Atlas Cloud uses. They are shadcn source files over these parts.

The headless layer does not replace [`/tool-parts`](./tool-parts.md). It reads AI SDK messages and stored rows through the same adapter, so a withheld input, an envelope and an approval id behave the same in both entries. Keep using `isToolPart` when you need the typed input of one tool, and `toolTitleOf` when one line is enough.

Create `Headless.tsx` and append each TypeScript block in order. The file typechecks with React 19 and draws any AI SDK UI message list.

`Headless.tsx`

## Read the calls

`useToolCalls` takes the messages a chat component already holds. It reads AI SDK UI messages, their tool parts, stored rows, `{ type: 'event', event }` envelopes and bare `ToolCallInput`s. A `ToolView` passes through unchanged, so a component can hand in what it already has.

```tsx
import {
  ToolCall,
  ToolGroup,
  cloudFormatter,
  useToolCalls,
  type ToolDecision,
  type ToolFormatter,
} from '@byatlas/agent-sdk/tool-view/react'

export function CallCount({ messages }: { messages: readonly unknown[] }) {
  const views = useToolCalls(messages)
  return <span>{views.length} tool calls</span>
}
```

The hook memoises on the message list. Pass `{ cwd }` as the second argument to shorten absolute paths against a workspace root.

## Draw a group

A group draws a summarised card or a list of rows. `ToolGroup.Root` provides the formatter and the decision handler, `ToolGroup.Summary` counts the group, and each `ToolCall.Root` owns one row. `ToolCall.Trigger` toggles the row and `ToolCall.Content` shows its body.

```tsx
type CallsProps = {
  messages: readonly unknown[]
  formatter?: ToolFormatter | undefined
  onDecision?: ((decision: ToolDecision) => void) | undefined
}

export function Calls({ messages, formatter, onDecision }: CallsProps) {
  const views = useToolCalls(messages)
  if (views.length === 0) return null

  return (
    <ToolGroup.Root views={views} formatter={formatter} onDecision={onDecision}>
      <ToolGroup.Summary />
      <ol>
        {views.map((view) => (
          <li key={view.callId}>
            <ToolCall.Root view={view}>
              <ToolCall.Trigger>
                <ToolCall.Title />
                <ToolCall.Target />
                <ToolCall.Stats />
                <ToolCall.Elapsed />
              </ToolCall.Trigger>
              <ToolCall.Content>
                <ToolCall.Diff />
                <ToolCall.Output excerpt={12} />
                <ToolCall.Approval>
                  <ToolCall.Approve />
                  <ToolCall.Deny />
                </ToolCall.Approval>
              </ToolCall.Content>
            </ToolCall.Root>
          </li>
        ))}
      </ol>
    </ToolGroup.Root>
  )
}
```

Each part decides whether it has anything to draw. `ToolCall.Elapsed` renders nothing while the call is open, `ToolCall.Diff` renders nothing without a diff, and `ToolCall.Approval` renders nothing without an approval. You can compose them without a condition.

## Replace the wording

Every string comes from the formatter: the title, the target, the stats, the state, the group sentence, the group measure, the group label a screen reader reads and the elapsed time. Start from `cloudFormatter` and replace the functions you want to change.

```tsx
export const concise: ToolFormatter = {
  ...cloudFormatter,
  state: (view) => (view.failed ? 'Failed' : cloudFormatter.state(view)),
  elapsed: (ms) => `${(ms / 1000).toFixed(1)} s`,
}
```

Pass `concise` as the `formatter` of `ToolGroup.Root` or of one `ToolCall.Root`. The formatter receives the `ToolView`, so it can read the typed target and measure instead of parsing a string. [The view model](./tool-view.md#write-your-own-wording) shows that for another language.

## Answer an approval

`ToolCall.Approve` and `ToolCall.Deny` call the decision handler of the group or the call. They stay disabled while the view has no approval. The decision carries the approval id, the call id, the exact unshortened input and the reason.

```tsx
export const replyOf = (decision: ToolDecision): { callId: string; approved: boolean } => ({
  callId: decision.approval.callId,
  approved: decision.approved,
})
```

Send that to your own approval route, or to the agent: `agent.respondToApproval({ callId, approved })`. [Ask before a tool runs](./durable.md#ask-before-a-tool-runs) shows the agent side. The buttons carry the default labels `Approve` and `Deny` from `DECISION_TEXT`; pass children to translate them.

## Check the result

Render one AI SDK message with a `tool-bash` part whose state is `output-available` and whose output has `exitCode: 1`. The row reads as failed, in the error tone, and the group summary counts it as failed. Then render a part with `policy: { input: 'withheld' }`: the input is gone and the title falls back to the tool name. An `approval-requested` part with `approval: { id }` gives a view whose `approval.approvalId` is that id. Answer it: the same part in state `approval-responded` with `approved: true` reads as running, and with `approved: false` reads as denied with the answer's reason; neither carries an approval, so no button is offered.

## See a working example

[`examples/headless-react.tsx`](../examples/headless-react.tsx) draws a group with a localised state, a controlled row and an approval card, and reads the decision.

For React Native, read [the native parts](./headless-react-native.md) next. For a renderer without React, read [the view model](./tool-view.md).
