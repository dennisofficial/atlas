# @dltech/atlas-ui

The Atlas design system: vendored shadcn `base-nova` components, the AI patterns built from them,
and the design tokens. `apps/web`, `apps/docs`, `apps/prototype`, `apps/storybook` and `apps/mobile`
consume it. The package ships TypeScript source with no build step.

## Owns

- The component library in `src/components`, written by the shadcn CLI.
- The AI patterns in `src/ai`: message, tool, reasoning, prompt input, diff viewer, file tree, the
  docs writing patterns (guide steps, callout, code group, type table, related cards) and the rest.
  Each pattern is presentational, with local prop types.
- The design tokens in `src/tokens`, as plain TypeScript.
- The generated stylesheet `theme.css`, and the hand-written `base.css` and `fonts.css`.
- The `cn` helper, the highlighting hooks and the development fixtures.

## Does not own

- Native components. `@dltech/atlas-ui-native` owns them, and it reads these tokens.
- App-specific composition. An app owns a composition that imports a Prisma type or a route.
- Storybook hosting. `apps/storybook` owns it.
- The TypeScript and React versions. The root `package.json` `overrides` pins them.

## Entry points

| Import                               | Use it for                                                                                                 |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `@dltech/atlas-ui`                   | `cn` and the tokens, from one import.                                                                      |
| `@dltech/atlas-ui/tokens`            | Pure token values. No platform import.                                                                     |
| `@dltech/atlas-ui/brand`             | Pure brand data: `EBrand`, `BRAND_PATHS`, `brandOfProvider`.                                               |
| `@dltech/atlas-ui/file-icons`        | Pure file and folder icon data and the name → icon resolver. No platform import.                           |
| `@dltech/atlas-ui/sandbox-boot-copy` | The sandbox start title, summary and display rules (open, header error, failed), with no platform import.  |
| `@dltech/atlas-ui/components/*`      | A vendored component, such as `components/button`.                                                         |
| `@dltech/atlas-ui/ai/*`              | An AI pattern, such as `ai/message` or `ai/tool`.                                                          |
| `@dltech/atlas-ui/lib/*`             | `lib/utils` (`cn`), `lib/language-of-path`, `lib/shiki-languages`, `lib/mermaid-parse`.                    |
|                                      | `lib/popup-motion`, `lib/notice-scroll`, `lib/chrome-overrides`, `lib/highlight-tokens`, `lib/diff-sides`. |
|                                      | `lib/mermaid-charts`, `lib/mermaid-scheme`, `lib/mermaid-contrast`, `lib/shiki-core`.                      |
| `@dltech/atlas-ui/lib/highlighter`   | The lazy shiki highlighter.                                                                                |
| `@dltech/atlas-ui/hooks/*`           | `hooks/use-highlighted-code`, `hooks/use-mobile`, `hooks/use-color-scheme`.                                |
| `@dltech/atlas-ui/fixtures/*`        | Development data, such as `fixtures/settings-agent`.                                                       |
| `@dltech/atlas-ui/fixtures/*.json`   | Raw recorded data, such as `real-transcript.json`.                                                         |
| `@dltech/atlas-ui/theme.css`         | The generated color variables.                                                                             |
| `@dltech/atlas-ui/base.css`          | The base layer and the safe-area variables.                                                                |
| `@dltech/atlas-ui/fonts.css`         | The Geist, JetBrains Mono and Space Grotesk faces.                                                         |

## Capabilities

### Browser activity

`ai/preview-browser` accepts a `tabAction` beside the scrollable tab list. It stays reachable when the tabs overflow. Pass `addressBar` to replace the default URL field with a custom search or address control.

`ai/browser-card` renders a collapsible `BrowserCard` from a title, ordered `BrowserActionView` items and the `open` state. An action holds an `id`, a `label` and one `EBrowserActionState` (`done`, `running`, `pending` or `failed`). The caller decides when to open the card and supplies display-safe labels, not raw tool inputs.

### Popup motion

- `lib/notice-scroll`: `noticeScrollOf({ clientHeight, scrollHeight, scrollTop })` returns `ENoticeScroll` so web and iOS agree when to show the bottom fade.
- `lib/popup-motion`: `popupMotion` is the shared Base UI popup transition; `popupChevronMotion` rotates the built-in trigger chevron.
- Popups enter in 150 ms with ease-out, a fade, a 0.96 scale and a 4 px slide. They exit in 100 ms with ease-in, a fade and a 0.96 scale. Reduced motion disables transitions and transforms.
- Select keeps selected-item alignment by default. When the popup overlays its trigger (`data-side="none"`), it uses a vertical scale without a side slide. `alignItemWithTrigger={false}` uses the standard dropdown motion.

### Read the tokens

- `semantic`, `EColorScheme`: the light and dark color maps.
- `SemanticTheme`, `SemanticToken`: the theme type and a token name.
- `primitives`, `Primitives`, `font`, `FontFaceName`, `radiusBase`, `radiusScale`, `radius`, `radiusPx`, `space`, `spacingUnit`.
- `ETextRole`, `typeScale`, `EFontFamily`, `EFontWeight`, `fontFaceNames`, `REM_PX`.
- `readingClasses`, `readingType`, `readingRole`, `READING_LEADING`, `READING_HEADING_LEADING`,
  `READING_MEASURE_REM`: the measure, the leading and the sizes of transcript text. Native
  body text uses `ETextRole.Reading`, Apple's 17pt body. Web body text stays 16px. Both have a
  26px line.
- `primitives.color.accentChoices` includes the shipped graphite (`#eaeaea`) accent and the sky, clay, slate, moss and plum alternatives.
- `buildThemeCss()`: the stylesheet text for the tokens.

### Mark a brand

- `EBrand`, `BRAND_PATHS`, `BrandPath`: every brand mark, as a titled path for a 24x24 viewBox.
- `brandOfProvider(providerId)`: the brand of a model provider, or `undefined` when it has none.
- `brandOfModel({ providerId, modelId })`: the brand of a model, from three sources in this order:
  the `vendor/` prefix of a routed `modelId` (gateway, OpenRouter), the model family, then the
  provider that serves it. A DeepSeek model routed through the gateway shows DeepSeek, not Vercel,
  and a `claude-*` model on a provider with its own mark shows Anthropic. Both the web and the
  native surface read the mark from here.

### Embed a browser viewport

`ai/preview-browser` takes `loading`, `error`, `onStop` and `onRetry` from a native browser shell: while `loading` and `onStop` are given the toolbar shows Stop in place of Reload, and a non-null `error` with `onRetry` shows a Retry action. `addressInputRef` reaches the address input without an autofocus of its own, so a host focuses and selects it when it chooses. `toolbarExtra` renders between the toolbar and the stage, for a bar a host owns. The module also exports `EPreviewStatus`, `PREVIEW_STATUS_LABEL`, `PreviewPort` and `PreviewBrowserTab`, for the ports and tabs a host lists. A tab shows its `favicon` only when its `status` is `Live` or absent. `EViewportKind` and the `Viewport` type describe the viewport that the host stores.

### Compose an AI pattern

- `ai/message`, `ai/message-response`, `ai/tool`, `ai/reasoning`, `ai/chain-of-thought`.
- `ai/message` `UserMessage` `onRetry`: the row shows a Retry action for a message that was not sent.
- `ai/message` `AgentMessage` `readAloud`: `{ state, onToggle }` puts the speaker right after Copy in the footer, and leaves it out while `streaming`. `state` is an `EReadAloudState`; `ai/read-aloud-action` draws each state, with a spinner while loading and three bars that stand still when paused.
- `ai/command-screen`: `CommandScreen({ command, output, running, note, exitCode })` draws one shell command as a terminal. While `running` it follows the newest output until the reader scrolls up, and follows again from the bottom. The caller strips escape sequences.
- `ai/speech-player`: the host controls playback through `SpeechPlayerProps`. Pass sentence starts as fractions in `ticks`.
  `SpeechPlayer` divides media times by `rate`. The scrubber calls `onSeekFraction` on press, drag or arrow keys.
  The player centres a pill in a narrow `@container` and fills a wide one with a dock bar.
- `ai/context`: `Context({ used, limit, tone })` draws the context ring and its usage card. The caller decides `tone` (`EContextRingTone`); the ring does not derive it from the percent. `caption` replaces the `used / limit` label. `contextToneClassOf(tone)` gives the text color class.
- `ai/message-images`: `MessageAttachments` shows image previews when an attachment has `src`; a file with `onActivate` renders an accessible opening button, a file with `href` renders a link, and a file without either remains a static card. `MessageImageThumb({ image, size })` draws one image at `EMessageImageSize.Thumb` or `Preview`, and opens it in a dialog. Use it when a surface renders its own image. Its button carries `data-gallery-image={image.id}`. With `onOpen`, or below a `MessageImageOpenProvider`, a click calls that opener and the thumb mounts no dialog of its own, so a host can open its own viewer such as `ai/image-carousel`.
- `ai/subagent-report`: each `SubagentReportEntry` can supply a `tail` node after its report body inside the expanded row, such as attachment controls.
- `ai/subagent`: the card reads "Ran the {name} agent" with the elapsed time, and an ended card carries an optional `files` summary (`count`, `added`, `removed`) at the end of that row. A running card shows no summary.
- `ai/subagent-row`: `SubagentRow` is the task-first row of one spawn in two lines. Line one holds a `status` icon (`ESubagentRowStatus`), the `title`, an optional `model` (`brand`, `label`), the `agentType`, then the `elapsed`, an optional `files` summary and a chevron. Line two is an optional `detail` (`text`, `error`, `live`), indented and muted or destructive, pulsing while `live`. With `onOpen` the whole row is a button; without it the row is inert. `id` lands on the outer element for a scroll target.
- `ai/subagent-group`: `SubagentGroup` is the card every sub-agent draws in, one member or many. The header holds overlapping `marks` (`brand` or `monogram`, or a terminal for a shell, pulsing while `running`), the `title`, a state mark (spinner while `running`, a check when settled, an X when `failed`, a stop mark when `stopped`), the `counts`, the wall-clock `span` and a chevron. The counts sit beside the state mark at every width; the title truncates and the span never wraps. At most `tileCap` (`SUBAGENT_TILE_CAP`, 5) marks show, then a `+N` tile. The card opens by default, whether it holds one member or many. Pass `defaultOpen={false}` to start it closed, or `open` and `onOpenChange` to control it.
- `ai/shell-row`: `ShellRow` is one background shell in the card, in one line and an optional second. It leads with a terminal icon, reads the `title` (the command), the `elapsed` clock and a `tone` mark (`EShellRowTone`: spinner running, check done, X failed), with an optional muted `detail` under the command.
- `ai/prompt-input`, `ai/confirmation`, `ai/diff-viewer`, `ai/code-viewer`, `ai/file-tree`.
- `ai/diff-viewer` `embedded`: drops the card frame, border and path/counts header, so an outer viewer owns the one header and the rows sit edge to edge. Inline diffs keep the card by default, and a zero total is left out of the header.
- `ai/prompt-controls`: `PromptControls({ label, children })` is the prompt card with its controls row and no text field, for a thread the operator does not write to. `PromptControlsRow` is the row both cards share.
- `ai/prompt-input` `onAttachFiles` adds the attach button, its file input, and the paste or drop of files. Without it the card offers no way to attach a file.
- `ai/prompt-input` `onRetryAttachment`: a failed chip shows a visible `Retry` action and an `Upload failed` line beside its name. No retry shows for a ready or uploading chip, without a handler, or while sending. The chip takes the same handler as `onRetry`.
- `ai/chat`, `ai/plan`, `ai/agents-panel`, `ai/terminal`, `ai/preview-browser`.
- `ai/preview-new-tab`: `PreviewNewTab({ ports, onOpen })` lists the exposed ports for a new preview tab. `PreviewOffline({ port })` is the notice for a port that is not listening.
- `ai/plan-summary`: `PlanSummary({ steps, onOpen })` is the composer's plan bar with its progress. `dockSummary(steps)` gives the done count and label it shows.
- `ai/detail-row`: `DetailRow` is one label and value row of a details section, with an optional icon, `meta`, `detail` line, actions and `indent`.
- `ai/help-tip`: `HelpTip({ label, children })` is the help button beside a field label. It opens `children` in a popover on hover or focus, and its accessible name is `About {label}`.
- `ai/file-search-results`: `FileSearchResults` lists file hits with the match runs marked. `splitPath(path)` gives the directory, the name and where the name starts.
- `ai/run-attention-strip`: `RunAttentionStrip` is the strip above the composer for a failed run, with its actions, dismiss and busy reason. `RunAttentionAction` is one of those buttons.
- `ai/run-failed-marker`: `RunFailedMarker({ label })` is the red monospace line that marks a failed run, with a cross before the `label`.
- `ai/naming-title`: `NamingTitle({ title, naming, fallback })` shows a shuffled stand-in line while the session names the thread, then settles on the title.
- `ai/changes-panel` opens on the folder tree with the outlined layout toggle. `selectedPath` with `onSelectFile` makes each file row select that file for a host-owned viewer: the row shows its file icon and `aria-current`, and no inline diff opens. Without the handler, a row expands its diff. A named status icon sits beside each file name, and every row ends at one trailing stats group that leaves out zero terms. A closed folder row shows its totals; an open folder row shows none.
- `ai/work-summary`: `WorkSummary` folds one work segment. `workSummaryTitle` gives its title: "Working for 3s" while `running`, "Worked for 3s" after, and `title` replaces it. While running, `hint`, then `live`, then `summary` fills the line under the title. An ended row shows `summary` alone. A positive `failures` count appears beside the title. Pass the segment rows as `children`. Without `defaultOpen` the row follows `running`.
- `ai/worked-divider`: `WorkedDivider` is the full-width button that folds a turn, with the caller's `label` and a chevron, an optional `files` summary, an optional `marker` node and a hairline. `open` and `onToggle` are controlled. `ai/files-changed` owns that summary as `FilesChangedSummary`, which `ai/subagent` shows too.
- `ai/run-collapse`: `RunCollapse` is the line that closes an open run from its end, "Collapse run" and an up chevron, then a hairline. It takes one `onCollapse` and sets `aria-expanded`. The caller draws it only while the run is open, after the run's last row, and passes the same toggle as the header.
- `ai/chat` keeps a scrolled-up reader in place: rows loaded above keep the anchor, rows added below do not move it. `fixedItemCount` names leading children (a header row) that stay first and are not messages.
- `Chat.topInset` adds a CSS length to the first scroll spacer for an overlaid header, without moving the viewport or changing bottom-follow behavior.
- `ai/chat` `onLoadOlder` returns the count of rows it loaded. Chat calls it when the viewport is within 400 px of the top. A load of 0 rows or a failure delays the next call by 1 s.
- `ai/chat` `jumpKey`: a change to a non-null value reattaches the follow and scrolls to the end.
- `ai/chat` sets `data-settling` on its root, which hides the viewport with `visibility`, from the first commit that has rows until the rows are measured and scrolled to the end (at most 8 frames), so the first visible frame is the newest message.
- `ai/chat` `ref` takes a `ChatHandle`. `centerWithinItem({ itemId, selector })` brings the row with that id into view, then scrolls so the first element under it that matches `selector` sits in the middle of the viewport and takes focus. It retries for up to 10 frames while the row mounts, and returns `false` when no row has that id.
- `ai/chat` `renderRail` receives `anchor`, `jumpToId(id)`, `offsetsOf(ids)` with one offset per id (`null` when that row is not in the list) and `scrollSizeOf()` for the whole list, so a surface can place its marks on a minimap of the transcript.
- `ai/transcript-rail` draws the marks of one transcript on its right edge as one slider. A mark holds a `key` (the row to jump to), a `preview` (the slider's name) and the `text` its card shows. `positions` gives each mark its share of the scroll size, and `focus` sets its opacity. Hover or the arrow keys select the nearest mark, and a click or Enter calls `onJump(key)`. The rail hides when the pane has no room for its gutter, and `topInset` starts it below an overlaid header.
- `ai/kpi-card`: `KpiCard({ kpis })` draws 1 to 3 numbers, each with its label, change, target and
  a small trend line, from `KpiCardItem` values the caller has already worded (`isGood` picks the
  change colour, `trend` is scaled 0 to 1). `variant="rows"` draws the same items as frameless rows
  with a divider between them: label and target, value, signed change (`delta`, else `change`) and a
  line in the verdict colour with its last point marked. `actionOf(index)` adds a control at the end
  of a row. `KpiCardPlaceholder({ count })` holds the same height. `KpiTrend` and `changeClassOf`
  are the same trend line and change colour for a surface that lays its numbers out itself.
  `KpiFenceProvider read={…}` makes every `ai/message-response` below it draw a ` ```kpi ` fence:
  `read({ source, closed })` returns `{ kpis }`, `{ pending }` or `null` for a code block. Without a
  provider the fence stays code.
- `ai/diagram-repair`: `DiagramRepairProvider` gives every `ai/message-response` below it a repair
  handler, and each message hands over its own text, so a broken chart repairs wherever it renders.
  `repairDiagrams={false}` opts one message out, as a streaming reply does.
- `ai/message-response` takes `rehypePlugins` for extra rehype processing, and `MessageRehypePlugin` is the type of one. `breaks` keeps a newline inside a paragraph as a line break, `messageId` names the message for the repair handler, and `onLinkClick({ href, event })` hands a link to the host.
  When `onLinkClick` is supplied, a local file link (`audit.json`, `../evidence/audit.json`, `/atlas/home/...`, `$ATLAS_CONTEXT_DIR/...`) reaches it exactly as authored: no browser-origin resolution and no dot-segment rewriting. A supplied `localFile` owns local file links instead, so the two never both route the same link.
- `base.css` highlights the active `data-speech-key` and dims completed sentences. An active non-prose `data-speech-kind` gets the Skipped badge.
- `ai/message-response` `localImage` and `localFile`: `ComponentType`s that render a markdown image or link whose source is not a web URL (a sandbox path such as `/atlas/home/...` or `$ATLAS_CONTEXT_DIR/...`, or a `file:` URL). They get the raw `path`, plus `alt` or the link's children. A bare path, a `file:` URL or an absolute `sandbox:/` or `sandbox:///` URL routes to them; a fragment, a protocol-relative URL and an unknown scheme or `javascript:` do not. Each routes only its own kind: `localImage` alone leaves file links to `onLinkClick`, and `localFile` alone leaves images to Streamdown. Without either, such sources keep Streamdown's default behaviour.
- `ai/message-response` `cacheAllImages`: route every image destination to `localImage`, with no restyle of the model text, so a surface that keeps a captured snapshot of every image can render it. It covers the local sources above plus `http:`, `https:`, `data:image` and `blob:`; a link keeps its own URL, including a reference definition shared by an image and a normal link. `isRemoteImageSource` is the predicate a surface uses to tell a reference the host never captured from an uncaptured historical path.
- `ai/mcp-server-mark`: `McpServerMark({ server, icon })` draws an MCP server's icon, or a letter tile when the server has none. `server` is the roster name. `icon` takes the `light`, `dark`, `lightEdge` and `darkEdge` fields of the server's icon.

- `ai/image-zoom`: `ImageZoom({ src, alt })` shows one image centred and fitted to its container. Wheel or trackpad pinch zooms at the cursor, a drag pans, a touch pinch zooms, and a double-click toggles fit and 250%. `+`, `-` and `0` work while the stage has focus. A floating toolbar offers zoom out, the level, zoom in and fit. Zoom runs from fit (100%) to 800%, panning stops at the image edges, and a new `src` resets to fit. `onZoomedChange(zoomed)` reports when the image leaves or returns to fit.
- `ai/image-carousel`: `ImageCarouselDialog({ images, index, open, onIndexChange, onOpenChange, onDownload, downloading, restoreFocus })` is a controlled dialog that pages through `CarouselImage`s (`id`, `alt`, optional `path`, optional `src`, optional `failed`). It shows the current image in `ImageZoom`, a spinner while `src` is missing and a notice when `failed` is set. The header shows `alt` as the title and, when `path` differs from `alt`, the path as its folder and file name. Prev and next buttons sit at the edges and hide at the first and last image, `ArrowLeft` and `ArrowRight` page, and a horizontal touch swipe pages while the image is at fit. A counter (`3 / 20`) shows when there is more than one image. `restoreFocus={false}` leaves focus to the host on close. With `onDownload` the header shows a download button, which spins and is disabled while `downloading` is set.

### Write documentation pages

- `ai/guide-steps`: `GuideSteps` numbers each `h2`/`h3` it contains with a counter badge and indents the body beside it. Pass one heading and its paragraphs per step.
- `ai/guide-callout`: `GuideCallout({ type })` composes `Alert`. `type` is an `EGuideCallout` (`info`, `warning`, `tip`); `title` replaces the default Note, Warning or Tip label, and `children` is the body.
- `ai/guide-code`: `GuideCode({ code, language, title })` highlights with `useHighlightedCode` in a `CodeBlock`, with the copy button beside the file name. `GuidePackageInstall({ packages, dev })` offers one tab per `EPackageManager` (`bun`, `npm`, `pnpm`, `yarn`) holding the install command. `GuideCodeGroup({ items })` tabs labelled snippets of `{ label, code, language, title }`.
- `ai/guide-type-table`: `GuideTypeTable({ members })` lists `GuideTypeMember`s as `name`, `type`, `description`, an optional `required` mark and `default`. A member with `members` opens a disclosure holding its nested members.
- `ai/guide-related`: `GuideRelated({ title, children })` lays out its `children` in a grid. The `title` is optional. Each child is a `GuideRelatedCard({ href, title, description, icon })` link card.
- `ai/image-zoom` and `ai/file-tree` serve a docs page as they are; a page draws a figure with `ImageZoom` and a repository tree with `FileTree`.

### Show a file type icon

`@dltech/atlas-ui/file-icons` exports `fileIconOf({ name, folder })`, `artOf({ icon, open })`, `FILE_ICON_ART`, `EFileIcon`, `EIconPart` and `IconPath` for a surface that draws its own icon. `ai/file-type-icon` exports `FileTypeIcon` and `FileIconsProvider`. `name` is a file or folder name, not a path. `folder` and `open` select folder art. Icons inherit the text color by default; wrap an explorer in the provider to use the original colors.

### Describe the sandbox start

- `sandboxBootTitle(state)`, `sandboxBootSummary({ steps, state, elapsedMs })`: the title and the
  progress of the sandbox start group. `sandboxBootDisplayOf(input)` returns the title, summary,
  `open`, `headerError` and `failed` values. `EBootStepState`, `bootStepErrorOf` and `formatElapsed`
  sit beside them. The module has no platform import, so `apps/mobile` reads the same words as `ai/sandbox-boot`.
- `ai/pod-section`: `PodSection` draws the Pod pane. `powerFailure` is the line a start Agent37
  abandoned puts above the usage figures, in destructive text in place of `message`, and the caller
  keeps the power action enabled as Retry. `powerError` stays the stop that failed. `failedTitle`
  replaces the header's `Failed` label with the provider's own title, and `startHint` is a muted
  line under the header, such as the slow-start note while Agent37 starts the pod.
- `ai/harness-notice`: `HarnessNotice({ title, tone })` draws one event of a run, with `body` in mono
  text by default and one step per `sections` entry. Pass a `markdown` component such as `MessageResponse` for a formatted, keyboard-scrollable body with a fade while more text follows. Sections stay plain text. `actions` is the row of buttons under the notice, each
  `{ label, onClick }`; `action` is a single button for a notice that offers one, and a notice with
  neither draws none. `working` spins the tone icon and marks the step running.

### Draw a terminal

- `ai/terminal-screen`: `TerminalScreen` draws one xterm body for a pty. `onData` gives the keystrokes, `onResize` gives each new `TerminalSize`, and `onReady` gives the size after the first fit. A `ref` is a `TerminalScreenHandle` (`write`, `clear`, `focus`); a write or a clear before the screen mounts is held and lands when it opens. `readOnly` stops keystrokes, `dimmed` dims the screen, and the text colours follow the colour scheme as it changes.
- `ai/terminal-tabs`: `TerminalTabs` is the row of terminal tabs above the screen. A "New terminal" button shows when `onNew` is given.
- `ai/terminal-panel`: `TerminalPanel` composes the header, the tabs, the state notice and the screen. It shows the screen while `Connected` and `Disconnected`, and the scrollback stays behind the reconnect bar. `noun` names the machine and defaults to `pod`.
- `ai/terminal-states`: one state of that frame, for a host that draws its own panel. `ETerminalConnection` names the four states, `connectionLabel` gives the header words, and `ConnectionHeader` draws them with a status dot or a spinner. `ConnectingNotice`, `PausedNotice` (a pod that paused after 30 idle minutes) and `DisconnectedBar` are the bodies a state shows.

### Pick a model

- `ai/model-selector`: `ModelSelector` lists pinned models before provider groups. Supply `ModelOption` entries in `models` and control `value` with `onValueChange`.
  The default `EModelSelectorVariant.Composer` suits the composer. Use `Field` for a form. `showRate` defaults to true.
- Only a runnable model shows effort and fast controls. The dial needs `effort` and multiple choices.
  The fast toggle needs model support and either `onFastChange` or an active `follow`. `follow.active` makes both controls read-only.
  Use `reconnectProviders` with `onReconnect` to offer a new sign-in.

### Show the state of a run

- `ai/agent-status`: `EAgentDisplay` names what one run does now. `agentDisplayLabel(display)` gives its words, `AgentStatusIcon` draws it in the colour of its state, and `needsAttention(display)` is true for a run that waits on the operator: `NeedsApproval` and `Failed`.
- `ai/pod-status-chip`: `PodStatusChip` is the header chip and popover for the pod. `status` is a `PodStatus` and `sizes` are the vCPU choices; the popover offers a size change only with `onResize`. `ResizeDeclinedError` closes the attempt without an error message. The module also exports `EPodState` and `chipLabel(status)`.
- `ai/notice`: `Notice({ icon, title, description, action })` is a centred message that fills its pane, with an icon tile, a title, a description and an optional action. Use it for an empty, waiting or unavailable pane.

### Enter text

- `ai/queued-messages`: `QueuedMessages` preserves queue order. `onSave` receives trimmed text.
  An edit without text or attachments calls `onRemove` instead. Without `onEditingChange`, the list controls which row the operator edits.
  A row in `stagedIds` dims and offers no edit or remove action.
- `ai/markdown-editor`: `MarkdownEditor` edits markdown in a rich view or a source view. `variant` is `EMarkdownEditorVariant.Field` for a bordered form field, or `Document` for a document that fills its container. `defaultSourceMode` starts in source, `readOnly` drops the toolbar, and a `value` from the host replaces the text. Past `maxLength` the field shows invalid and keeps the text.

### Check a diagram

- `lib/mermaid-parse`: `parsesAsMermaid(source)` loads mermaid on demand and reports whether the
  source parses. A repaired diagram is checked with it before it replaces the broken one.
- `lib/mermaid-charts`: `mermaidChartThemeVariables` and `MERMAID_CHART_CSS` theme xy charts and
  pie charts from the `--chart-N`, `--foreground`, `--muted-foreground`, `--border`, `--card` and
  `--background` CSS variables. The web message view and the iOS diagram view both use them.
- `lib/mermaid-scheme`: `mermaidPaletteOf(scheme)` and `mermaidSchemeVariables(palette)` set
  mermaid's `base` defaults (`darkMode`, `background`, `primaryColor`, `lineColor`, …) from a
  scheme's colours, so a diagram part the theme CSS does not cover still matches the scheme.
- `lib/mermaid-contrast`: `mermaidWithReadableLabels(svg)` sets label colours on flowchart nodes
  with custom opaque fills. It keeps authored colours that meet 4.5:1 contrast. Requires a DOM.
- `hooks/use-color-scheme`: `useColorScheme()` returns the `EColorScheme` of the root element and
  follows its `data-theme` and `class`. `colorSchemeOf(element)` reads one element.

### Highlight code

- `useHighlightedCode(value, language)`: the renderable lines of a code string, once shiki loads.
  A line is a string or a line of React nodes. With no highlighter it returns plain text lines.
- `lib/highlighter`: `loadHighlighter(language)`, `highlightCode(code, language)` (one node for each line, or `null` for an unlisted language) and `resolveLanguage(language)`.
- `lib/shiki-core`: the one shiki highlighter, its language loader and `resolveLanguage(language)`. The web highlighter and `lib/highlight-tokens` read it, so one grammar loader serves both surfaces.
- `lib/highlight-tokens`: `highlightTokens({ code, language, dark })` returns `CodeTokenLines` of `ICodeToken` colored runs in the github-light or github-dark palette, or `null` for a language it does not list. The runs join back to the exact source. `@dltech/atlas-ui-native` draws them.
- `lib/language-of-path`: `languageOfPath(path)` returns a shiki language name or `null`.
- `lib/diff-sides`: `diffSides(lines)` splits a diff into the file as it was and as it will be, and `placeHighlighted` puts each highlighted side back on its row. Pure, no platform import: the web viewer and iOS draw one diff the same way.
- `hooks/use-mobile`: `useIsMobile()` is true below 768 px.

### Find a chrome class

- `lib/chrome-overrides`: `chromeOverridesIn({ source, fileName, componentSpecifiers })` returns each chrome class that a TSX source passes to a design-system component. A spec uses it to enforce the chrome rule.

## Usage

An app imports the stylesheets once in its global CSS. Then it imports one component by name.

```ts
import { Button } from '@dltech/atlas-ui/components/button'
import { Alert, AlertDescription } from '@dltech/atlas-ui/components/alert'
```

```css
@import "@dltech/atlas-ui/theme.css";
@import "@dltech/atlas-ui/base.css";
```

## Rules

- Import a component through `@dltech/atlas-ui/components/<name>`. Do not add a second component
  library to an app.
- Use a semantic utility such as `bg-primary` or `text-muted-foreground`. Do not use a raw hex
  value, and do not pass a chrome class such as `p-*`, `gap-*`, `rounded-*` or `shadow-*` to a
  design-system component. A spec fails on it.
- Select a variant with the component's own props. Use `className` only for layout.
- Do not hand-edit `theme.css`. Run `bun run --filter @dltech/atlas-ui generate` after a token
  change.
- Point Tailwind's `@source` at this package's `src/`, and list the package in a Next app's
  `transpilePackages`.
- Import `@dltech/atlas-ui/tokens` in a pure context. It has no platform module.

## See also

- [AGENTS.md](./AGENTS.md) for the vendored files, the deliberate forks and the story rule.
- `docs/package-readmes.md` for the shape of a package README.
