# Guide: headless tool calls in React Native

A native tool row needs a `Pressable` with an accessible label, an expanded state that VoiceOver reads, a body that does not exist while the row is closed, and an approval button that reports the approval id. The layout is yours, and so is every word.

The React Native parts are that behaviour, unstyled, as `View`, `Text` and `Pressable`. This page builds one list, then lists every part, then shows styling and accessibility. It follows [headless tool calls](./headless.md), and the parts match [the React parts](./headless-react.md) by name, so one design works on both.

Create `Calls.tsx` and append each TypeScript block in order.

## Draw a list

`useToolCalls` reads the messages. `ToolGroup.Root` provides the formatter and the decision handler. Each `ToolCall.Root` owns one row; its trigger sets `accessibilityRole="button"` and `accessibilityState={{ expanded }}`, and its content renders only while the row is open.

```tsx
import { StyleSheet, Text, View } from 'react-native'

import {
  ToolCall,
  ToolGroup,
  cloudFormatter,
  useToolCalls,
  type ToolDecision,
  type ToolFormatter,
} from '@byatlas/agent-sdk/tool-view/react-native'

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
      <ToolGroup.Summary style={styles.summary} />
      {views.map((view) => (
        <ToolCall.Root key={view.callId} view={view}>
          <ToolCall.Trigger>
            <View style={styles.row}>
              <ToolCall.Title style={styles.title} />
              <ToolCall.Target style={styles.target} numberOfLines={1} />
              <ToolCall.Stats style={styles.stats} />
            </View>
          </ToolCall.Trigger>
          <ToolCall.Content style={styles.body}>
            <ToolCall.Diff
              renderLine={(line) => (
                <Text style={line.kind === 'added' ? styles.added : styles.line}>{line.text}</Text>
              )}
            />
            <ToolCall.Output excerpt={6} style={styles.output}>
              <Text style={styles.line} numberOfLines={6}>
                {view.detail.lines.slice(-6).join('\n')}
              </Text>
            </ToolCall.Output>
            <ToolCall.Approval style={styles.approval}>
              <Text style={styles.title}>This call needs an answer.</Text>
              <ToolCall.Approve style={styles.approve}>
                <Text style={styles.approveText}>Approve</Text>
              </ToolCall.Approve>
              <ToolCall.Deny style={styles.deny}>
                <Text>Deny</Text>
              </ToolCall.Deny>
            </ToolCall.Approval>
          </ToolCall.Content>
        </ToolCall.Root>
      ))}
    </ToolGroup.Root>
  )
}

const styles = StyleSheet.create({
  summary: { paddingVertical: 8, color: '#737373', fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  title: { fontWeight: '600' },
  target: { flexShrink: 1, color: '#737373' },
  stats: { marginLeft: 'auto', color: '#737373', fontVariant: ['tabular-nums'] },
  body: { gap: 8, paddingBottom: 12 },
  line: { fontFamily: 'Menlo', fontSize: 12 },
  added: { fontFamily: 'Menlo', fontSize: 12, color: '#15803d' },
  output: { backgroundColor: '#f5f5f5', padding: 8 },
  approval: { borderWidth: StyleSheet.hairlineWidth, borderColor: '#d4d4d4', padding: 8, gap: 8 },
  approve: {
    backgroundColor: '#171717',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 6,
  },
  approveText: { color: '#ffffff' },
  deny: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#d4d4d4',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 6,
  },
})
```

`ToolCall.Status` draws the state as a word. Add it to the row, or hide it with `accessibilityElementsHidden` when the icon already carries the state for sighted readers.

## Start a row open

Without props a row owns its open state and starts closed. `defaultOpen` starts it open, which suits a failed call or a row the person just expanded in a previous screen. Pass `open` and `onOpenChange` to control it from your own state.

```tsx
import { Text } from 'react-native'

import { ToolCall, type ToolView } from '@byatlas/agent-sdk/tool-view/react-native'

export function FailedCall({ view }: { view: ToolView }) {
  return (
    <ToolCall.Root view={view} defaultOpen={view.failed}>
      <ToolCall.Trigger>
        <Text>{view.name}</Text>
      </ToolCall.Trigger>
      <ToolCall.Content>
        <ToolCall.Output excerpt={10} />
      </ToolCall.Content>
    </ToolCall.Root>
  )
}
```

The `view` type is `ToolView` from this entry. Import it where the row lives.

## The parts

| Part                                                     | Props                                                                         | Element and `testID`                                                                                       |
| -------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `ToolGroup.Root`                                         | `views?`, `formatter?`, `onDecision?`                                         | `View`, `tool-group`, with `accessibilityLabel` counting the calls                                         |
| `ToolGroup.Summary`                                      | `TextProps`, `asChild?`                                                       | `Text`, the formatter sentence, or your own element with `asChild`                                         |
| `ToolGroup.Measure`                                      | `TextProps`, `asChild?`                                                       | `Text`, the formatter measure, or your own element with `asChild`                                          |
| `ToolCall.Root`                                          | `view`, `formatter?`, `open?`, `defaultOpen?`, `onOpenChange?`, `onDecision?` | `View`, `tool-call-<kind>:<state>:<tone>`                                                                  |
| `ToolCall.Trigger`                                       | `PressableProps`                                                              | `Pressable`, `tool-trigger-…`, `accessibilityRole=button`, `accessibilityState={ expanded }`               |
| `ToolCall.Content`                                       | `ViewProps`                                                                   | `View`, `tool-content-…`, rendered only while open                                                         |
| `ToolCall.Title`, `Target`, `Status`, `Stats`, `Elapsed` | `TextProps`, `asChild?`                                                       | `Text` with the formatter string, or your own element with `asChild`; `Elapsed` renders nothing while open |
| `ToolCall.Diff`                                          | `ViewProps`, `renderLine?(line, hunk)`                                        | `View`, `tool-diff-…`, one `View` per line                                                                 |
| `ToolCall.Output`                                        | `ViewProps`, `excerpt?`                                                       | `View`, `tool-output-…`, or nothing without lines                                                          |
| `ToolCall.Approval`                                      | `ViewProps`                                                                   | `View`, `tool-approval-…`, or nothing without an approval                                                  |
| `ToolCall.Approve`, `ToolCall.Deny`                      | `PressableProps`                                                              | `Pressable`, `tool-approve-…` / `tool-deny-…`, `disabled` without an approval                              |

A text part renders a plain `Text`. Pass `asChild` to render the string into your own element instead: the part clones its single child, keeps the child's props, merges its `style` under yours and runs its handlers first. Use it to give the text your design system's component and keep it a single leaf. Nested React Native `Text` inherits only from a parent React Native `Text`, so a part that wrapped another `Text` inside a native text view would lose its style and its single-line behaviour.

The trigger's own `Pressable` props are spread after its accessibility defaults, so a `testID` or a `style` of yours wins.

The `testID` trait is `<kind>:<state>:<tone>`, for example `tool-trigger-shell:failed:error`. It is stable for a given state, so a test finds a row by what happened, not by its index.

## Answer an approval

`ToolCall.Approve` and `ToolCall.Deny` report `{ approved, approval: { approvalId, callId, input, reason }, view }` to the `onDecision` of the call, or of the group. They stay disabled while the view has no approval, and VoiceOver reads them as disabled. The default labels are `Approve` and `Deny`; pass a `Text` child to translate.

The `input` is the exact input the model proposed. Show it in the approval block before the person answers, not the shortened title.

## Style it

Styles are plain React Native styles. A part accepts `style` in the usual way, and a diff line takes a `renderLine` render prop so the colour decision stays in your app.

To style a text part with your own component, pass it as the `asChild` child. The part fills it with the formatter string, so nothing is nested inside another `Text`.

```tsx
import { Text, type TextProps } from 'react-native'

import { ToolCall, type ToolView } from '@byatlas/agent-sdk/tool-view/react-native'

const TraceText = ({ style, ...props }: TextProps) => (
  <Text style={[{ color: '#828282', fontSize: 13 }, style]} {...props} />
)

export function Title({ view }: { view: ToolView }) {
  return (
    <ToolCall.Root view={view}>
      <ToolCall.Trigger>
        <ToolCall.Title asChild>
          <TraceText numberOfLines={1} />
        </ToolCall.Title>
      </ToolCall.Trigger>
    </ToolCall.Root>
  )
}
```

Use the view for conditional styles: `view.failed` for a red title, `view.live` for an activity indicator, `view.tone` for a lane colour. For a diff, `renderLine` receives core's `DiffLine` with its `kind`; compare it to `'added'`, `'removed'` or `'context'`. For long output, `excerpt` limits the output part to the last lines, and `numberOfLines` on your own `Text` keeps the height fixed.

## Accessibility

- The trigger is a `Pressable` with `accessibilityRole="button"`, `accessibilityState={{ expanded }}` and a default `accessibilityLabel` from the formatter title. Pass your own label when the title is only the tool name.
- The content is not rendered while the row is closed. There is no `aria-controls` on native; the expanded state is the relation.
- `ToolCall.Status` gives the state as text. Colour alone does not reach a screen reader.
- The approve and deny buttons are disabled without an approval, and read as disabled.
- A group announces how many calls it holds through `accessibilityLabel` on `ToolGroup.Root`. Keep that label, or pass a `View` wrapper with your own heading.

## Check the result

Tap a row: it expands and its trigger reads "expanded" in VoiceOver. Double-tap again: it collapses and the body is gone from the tree. Open an `approval-requested` call: approve and deny are enabled, and a press reports the approval id and the exact input. A failed call gets a testID that ends in `failed:error`.

## See a working example

[`examples/headless-react-native.tsx`](../examples/headless-react-native.tsx) draws the same list with `StyleSheet`, a rendered diff line and an approval row.
