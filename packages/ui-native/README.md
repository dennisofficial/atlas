# @dltech/atlas-ui-native

React Native components for the Atlas mobile app. The package reads the design tokens of
`@dltech/atlas-ui`. It draws with `react-native` primitives, so the app and the web share one
palette and one type scale. `apps/mobile` is the only consumer.

## Owns

- The native components: `Alert`, `Avatar`, `Bubble`, `Button`, `Card`, `CodeBlock`, `HarnessNotice`,
  `Icon`, `Input`, `KpiCard`, `KpiTrendLine`, `Markdown`, `Reasoning`, `RunCollapse`, `Separator`, `Spinner`, `Switch`, `Text`, `Trace`, `WorkedDivider`, `FilesChangedSummary`, `AtlasMark`,
  `BrandMark` and `FileTypeIcon`.
- The native theme hooks: `useTheme`, `useScheme`, `useIsDark`.
- The text tone enum `ETextTone`. The package re-exports `ETextRole`, `EFontFamily` and
  `EFontWeight` from `@dltech/atlas-ui/tokens`.
- A small markdown renderer with no web view.

## Does not own

- The token values. `@dltech/atlas-ui/tokens` owns them.
- The web components. `@dltech/atlas-ui` owns them.
- Navigation, screens and data. `apps/mobile` owns them.
- The general icon set. `lucide-react-native` owns it. File and folder artwork comes from
  `@dltech/atlas-ui/file-icons`.

## Entry points

| Import                                    | Use it for                                           |
| ----------------------------------------- | ---------------------------------------------------- |
| `@dltech/atlas-ui-native`                 | Every native component, theme hook and type enum.    |
| `@dltech/atlas-ui-native/markdown-images` | `markdownImagesOf`, pure and free of `react-native`. |

## Capabilities

### Draw a surface

- `Card`, `CardList`, `CardRow`: a card, and the rows of a divided list.
- `KpiTrendLine({ trend, width, height, color, marksLast })`: the small line of a KPI on its own, from
  the 0 to 1 `trend` of an `IKpiCardItem`. It draws nothing with fewer than two points.
- `KpiCard({ kpis })`: 1 to 3 numbers, each with its label, change, target and a small trend line, from
  `IKpiCardItem` values the caller has already worded (`isGood` picks the change colour, `trend` is
  scaled 0 to 1). `variant="rows"` draws the same items as frameless rows with a divider between them:
  label and target, value, signed change (`delta`, else `change`) and a line in the verdict colour with
  its last point marked; `actionOf(index)` adds a control at the end of a row.
  `KpiCardPlaceholder({ count })` holds the same height. `KpiFenceProvider value={read}`
  makes every `Markdown` below it draw a ` ```kpi ` fence: `ReadKpiFence` takes `{ source, closed }`
  and returns a `KpiFenceReading`, `{ kpis }` or `{ pending }`, or `null` for a code block. Without a
  provider the fence stays code. Pass `streaming` to a `Markdown` whose `value` is still arriving:
  only then does an open fence wait. Otherwise it is read as it stands.
- `Alert` with `EAlertTone`: a short message with an icon.
- `HarnessNotice` with `EHarnessNoticeTone`: a notice from the harness. `meta` is a node pinned to the
  end of the notice's first line, such as a files-changed summary. Pass `markdown` to render the body in a labeled scroll view that fades at the bottom until you reach the end. Other bodies stay monospace.
- `Separator`, `Rule`: a line between two items.
- `AtlasMark`: the Atlas mark.
- `BrandMark`: the mark of a brand from `@dltech/atlas-ui/brand`. It takes the brand, a `size` in
  pixels and the `color` for a mark that draws in the current colour.

### Draw text

- `Text` with `ITextProps`: a styled text run. It takes a `size` from `ETextRole`, a tone, a
  family and a weight. `tight`, `leading` and `color` override the letter spacing, the line height
  and the tone color. A `selectable` Text on iOS is a `UITextView`
  (`@bsky.app/react-native-uitextview`): a long press selects a word, handles extend the range and
  the native edit menu acts on it. Nested Text spans keep their style and `onPress`. `TextSpan` is
  that inheriting span: it takes the React Native `TextProps`, so an inline node can carry its own press
  without changing the size or colour of the prose around it.
- `ETextRole`, `ETextTone`, `EFontFamily`, `EFontWeight`: the values of those props.
- `Markdown` with `IMarkdownProps`: a markdown `value` as native blocks, including code and tables. `compact` uses small text for prose, lists and headings in notices.
  It links bare URLs and email addresses. `selectable` and `tone` pass to the text runs. `breaks` keeps a newline inside a paragraph as a line break. `renderDiagram` takes
  `IRenderDiagramArgs`, `{ source, closed }`, for a fenced block whose language is `mermaid`, so the
  app can draw a real diagram in place of the code. Without it, a mermaid fence draws as code.
  `sources` with `IMarkdownSources` routes captured destinations: `isCaptured` marks a destination the caller holds a durable copy of, `picture` takes `IMdImageArgs` `{ source, alt }` and draws a view as its own block outside the text, `image` takes the same arguments and draws inside the text run, `math` takes `IMdMathArgs` `{ source, display }`, and `file` takes `IMdFileArgs` `{ source, children }`. Each returns the node to draw; `undefined` keeps the parser's fallback. Only `$$…$$` is math and a single `$` stays money; `$$x$$` inside a line is inline math, as on web, and a block comes only from a line that opens with `$$` (optional metadata after it, ignored, as in remark-math) and closes on a line of only `$$` (at least as long). `display` is true for a block, and without `math` the formula draws as its `$$…$$` source. An image inside a paragraph leaves the prose run and draws on its own line, so a selectable run splits around it; `picture` is asked first, then `image`, and without either that line draws the alt text. An image in a list or a table cell stays in the text and only asks `image`. Return a view that measures itself from `picture`: iOS gives it no height inside a selectable text run. Inline and reference-style links share the definition table, and a destination without a safe scheme or `isCaptured` stays plain text.
  `markdownImagesOf(text)` from `/markdown-images` lists the `{ source, alt }` of every image `Markdown` would draw, in order, with the same grammar: images inside code are skipped and reference-style images resolve.
  `onCopyCode` is the copy handler every fenced block offers; without it a code block shows no Copy button.
  `onLinkPress` receives the raw `href` of a pressed link and returns whether the app handled it. When it
  returns `true` the link does nothing more. When it returns `false` or is absent, an `http`, `mailto` or
  `tel` link opens in the system app. A local href, such as `/atlas/artifacts/shot.png`, is a link only
  while `onLinkPress` exists; without it the label stays plain text, and a local href never opens in the
  system app.
  `speech` with `IMarkdownSpeech` marks each sentence of the prose for read-along. `split` and
  `createKeyer` are the caller's core sentence splitter and keyer, so a rendered sentence carries the
  same content key as the caller's speech segments; `activeKey` gets a soft highlight, a key where
  `isDone` returns true is dimmed, and `onPressKey` fires on tap. A code fence, table or mermaid
  diagram whose key is active gets an outline and a Skipped badge. `speechKeysOf({ markdown, split,
  createKeyer })` is the key list the renderer produces, for a caller that checks it against its
  segments.
- `CodeBlock` with `ICodeBlockProps` and `IMdCodeBlock`: a fenced code block with its language header, a Copy button in that header and a horizontal scroll body. `onCopy` receives the raw fence source, never the language, and the button becomes a check for two seconds once it resolves. A closed fence takes the shiki github-light or github-dark token colors, the same as web; an open fence stays plain text until it closes, and so does one over 20 000 characters or 1 000 lines. The body stays one selectable text for native long-press selection.
- `useCodeHighlight({ code, language, dark, highlightable })`: the shiki token lines for one body, cached by language, scheme and source, and `null` until they arrive so the caller draws plain text first. `shouldHighlight({ closed, value })` is the size gate it takes, and `RELAXED_LEADING` is the leading the code bodies use.

### Draw an action or an entry

- `Button` with `IButtonProps`, `EButtonVariant`, `EButtonSize`: a pressable button, which can show
  an icon, a leading node and a loading state. `hitSlop` widens the touch area past the
  44 pt minimum, and `onPressIn` / `onPressOut` drive press feedback such as a bounce. `wraps` lets
  a long label break onto more lines, and `hint` is read out after the label.
- `Input` with `IInputProps`, `InputRef`: a text field.
- `Avatar` with `EAvatarSize`, `Icon`: an avatar, and a lucide icon.
- `FileTypeIcon`: a file or folder icon matched by `name`. Pass `folder` and `open` for folder
  state, `colored` for source colours (monochrome by default), and `size` in pixels (16 by default).
- `Spinner`: the Atlas loading spinner, the same turning `LoaderCircle` as the web `Spinner`.
- `Switch`: a native switch drawn with the Atlas tokens, the same colours as the web `Switch`:
  primary track when on, `input` track when off. `switchColorsOf` is the pure colour decision. It
  returns `ISwitchColors`.
- `Bubble`, `MessageActions`, `MessageAction`, `MessageFooter`: a message and its actions. A
  `MessageAction` shows `icon` (a Lucide icon), or a `renderIcon` node when one is given, for an
  action whose glyph changes with its state.

### Draw a run

- `Trace`, `TraceLine`, `TraceIcon`, `Step`, `ETraceStatus`: the rows of an agent trace. The title
  and the description of a `TraceLine` are selectable on iOS, so a long press on a tool title or an
  elapsed time starts native text selection. Keep press handlers off those texts: a selectable text
  that owns a long press cancels its own selection. The row's `Pressable` carries a no-op long press
  instead, so lifting the finger after a selection hold does not toggle the row; a tap still does.
  `titleLines` caps the title at that many lines (1 by default; `Step` passes it through). `detail`
  draws a second row under the title, aligned with the title's left edge, for facts too long to
  share the first line, such as an elapsed time and the files changed. `trailing` puts a node at the
  right edge of the line, after the disclosure chevron a `Step` draws when it opens; the work row
  uses it for its failure count.
- `Reasoning`: a reasoning block. The live tail and the finished body are both selectable.
- `WorkedDivider`: the row that folds an ended turn, such as "Worked for 4m 12s". The caller gives
  the `label`, plus `open` and `onToggle`; it keeps no state. A `files` summary draws on the right,
  and a `null` shows no summary and no count in the accessibility label.
- `RunCollapse`: the line that closes an open fold from its end. `onCollapse` folds it again; the
  row reads "Collapse run" with an up chevron and a hairline, and the caller shows it only while the
  fold is open.
- `FilesChangedSummary`: the "3 files +12 −4" line for a row that has no divider. `files` is
  `{ count, added, removed }`.

### Read the theme

- `useTheme()`: the semantic theme of the current scheme.
- `useScheme()`, `useIsDark()`: the scheme, and whether it is dark.
- `resolveTheme(system)`, `schemeOf(system)`: the same values without a hook.
- `withAlpha({ color, alpha })`: a `#rrggbb` color with an alpha channel. It returns any other
  value unchanged.

## Usage

```tsx
import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'

const Row = ({ label }: { label: string }) => (
  <Text size={ETextRole.Sm} tone={ETextTone.Muted} style={{ padding: space(2) }}>
    {label}
  </Text>
)
```

## Rules

- Read a color through `useTheme()` or `resolveTheme`. Do not hard-code a color value.
- Read a size through `space`, `radius` or `typeScale` from `@dltech/atlas-ui/tokens`.
- Use `lucide-react-native` for an icon, and pass it to `Icon`.
- Show loading with `Spinner`, never the iOS `ActivityIndicator`.
- Add a component here only when `@dltech/atlas-ui` has no native equivalent.
- Keep `react-native`, `react`, `react-native-svg`, `lucide-react-native` and
  `@bsky.app/react-native-uitextview` as peer dependencies. The app supplies them.

## See also

- `apps/mobile/src/sessions/session-row.tsx` for a real consumer.
- [AGENTS.md](../ui/AGENTS.md) for the token rules the web package states.
