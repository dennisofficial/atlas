# @dltech/atlas-native-commands

The native session commands. The API adds them to the command registry of every session.

## Owns

- The fourteen command specs, their zod arguments, their argument hints and the text form of `rewind`,
  `summarise`, `rename`, `resize`, `rotate` and `resume`.
- The holder handlers for `rewind`, `summarise`, `rotate` and `resume`, which run in the agent host.
- The control handler for `rename`, which sets the session title. A bare `/rename` asks the caller's
  suggester for a name from the transcript.
- The disk limit of a resize.

## Does not own

- The command contract, the registry, the catalogue and the parser. `@dltech/atlas-commands` owns
  them.
- The handlers that apply a resize and a pod replace. The control plane supplies them for each
  session.
- The commands of a feature, such as `/shell-kill`, `/agent` and `/service`. They live in that plugin.

## Entry points

| Import                          | Use it for                                                           |
| ------------------------------- | -------------------------------------------------------------------- |
| `@dltech/atlas-native-commands` | The specs, the two handler maps, the resize pieces and the refusals. |

## Capabilities

### The command list

- `nativeCommands`: the specs, in declaration order — `rewind`, `rename`, `summarise`, `rotate`,
  `resume`, `resize`, `cancel-resize`, `replace-pod`, `model`, `help`, `skills`, `mcp`, `shells`,
  `artifacts`.
- `nativeCommandHandlers`: one holder handler for each `host` command, keyed by `inboxKind`.
- `nativeControlHandlersOf({suggestName})`: the `rename` handler, keyed by the command name.
  `suggestName({sessionId})` answers a name for a bare `/rename`, or `null` to refuse.
- `RenamePlane`, `SessionNameSuggester`: the ports the `rename` handler needs.
- `rename`, `resize`, `resizeArgs`, `RESIZE_MAX_DISK_GB`: the rename and resize specs, and the
  resize disk limit of 100 GB. The API supplies the resize handler, so `nativeControlHandlersOf` has
  none for it.
- `cancelResize`, `cancelResizeArgs`: the cancel spec, which takes an empty argument object and
  cancels a resize that waits for the pod to go idle.
- `replacePod`, `replacePodArgs`: the replace spec, which takes `{ confirmed: true }`. It
  retires the pod's Agent37 instance and lets the next wake create a fresh one with a full setup.
  It is `listed: false`, so no slash catalogue offers it. A surface sends it after a confirmation;
  typed `/replace-pod` text is always refused and points at the Replace pod button. The API
  supplies its handler.
- `model`, `help`, `skills`, `mcp`, `shells`, `artifacts`: the client commands. Each opens one
  `EClientAction` (`ModelPicker`, `CommandList`, `Skills`, `Mcp`, `Shells`, `Artifacts`) and none runs
  anywhere on the server. A surface without the panel hides the name. The TUI opens all six.

### Read a rewind target

- `rewindTargetOf({ events, toSeq })`: the draft to edit again, or the reason to refuse. Only a
  `user-said` event can be a target, and not the last event.
- `REFUSAL_NOT_A_MESSAGE`, `REFUSAL_NOTHING_TO_REWIND`: the refusal texts.
- The `rewind` spec in `nativeCommands` reads the message sequence from its text. An absent or
  non-numeric argument refuses with `REFUSAL_REWIND_NEEDS_LINE`, the sentence that points at the
  picker.
- The handler takes an optional `scope` of `ERewindScope`. A rewind without a scope changes only
  the chat. With `code-and-chat`, the handler restores the code from the thread's newest checkpoint
  before the message. The `history-rewound` event then carries that checkpoint ref and the
  backup ref. The handler refuses with `REFUSAL_NO_CODE_CHECKPOINT` when no checkpoint covers an
  earlier message, or when the host has no main thread.
- The `summarise` spec in `nativeCommands` reads its text too. `/summarise` with no argument targets
  everything before the last of your messages; `/summarise <seq>` targets a named boundary. Any
  other argument refuses with `REFUSAL_SUMMARISE_ARGS`. `summariseArgs` leaves `throughSeq` optional
  for the default.

### Rotate the context

- `rotate`: the spec. It takes optional `instructions`, and its text form trims them.
- `writeSummary({model, origin, threadId, transcript, carried, timeoutMs, signal})`: write a
  summary of a transcript with the session's model, optionally after the latest messages of that
  range, which stay word for word. `/summarise` and the automatic summary both use it, and
  `SUMMARY_TIMEOUT_MS` (10 minutes) is its default deadline.
- `writeWithFittingTranscript({events, fromSeq, throughSeq, windowTokens, carriedChars,
  requestCharsOf, timeoutMs, signal, write})`: write from a transcript, and write again with a
  smaller one when the provider refuses the request as too long. It learns the real characters per
  token from the count in the error (or halves the budget), tries `TRANSCRIPT_OVERFLOW_ATTEMPTS`
  times at most, and throws `TranscriptOverflowError` once they are spent. One deadline covers all
  attempts; any other error, an abort and a timeout stop at once. `/summarise`, the automatic
  summary and `rotateNow` use it.
- `summaryRequestCharsOf({transcript, carried})`: the request size a summary attempt sends.
- `rotateNow({model, visibleEvents, append, instructions, auto, inboxId, windowTokens, signal, log})`:
  ask the model for a handoff brief, then append one `rotated` event. `windowTokens` sizes the
  transcript and the fallback brief to the model's window. A visible operator message or a visible
  `history-compacted` counts as content, so a thread whose request a summary covered still
  rotates; an empty thread is refused. The transcript starts at the previous
  boundary itself, so the brief is written with the previous brief in view. The automatic rotation after a turn
  calls it too, and so does the pre-step relief of a running turn, which passes its abort `signal`.
  The brief prioritizes the operator's unanswered question. The optional instructions guide the brief, not the next task.
  When the model returns an empty brief, its content filter blocks it, or every attempt overflows
  the context, Atlas builds the brief without a model: the instructions, the messages since the last
  rotation and the end of the transcript, sized to the window so the new context fits. The rotation
  still happens.
  A manual `/rotate` passes its `inboxId`, which lands on the event so it closes that command.
  After the `rotated` event it appends one `context-loaded` event for each current context block, so
  the blocks stay after the rotation. A `context-loaded` event alone does not count as work for a
  new rotation.
- `REFUSAL_ROTATE_NOTHING`, `REFUSAL_ROTATE_NO_MODEL`, `REFUSAL_ROTATE_UNCHANGED`,
  `REFUSAL_ROTATE_FAILED`: the refusal sentences of the handler.
- A run while a sub-agent works appends one `rotation-pending` with the running agents, the
  caller's instructions and the manual command's `inboxId`, and the holder rotates once the last
  one ends.
- `ROTATE_TIMEOUT_MS`: the 10-minute limit on the model call, covering every attempt.

### Resume a stopped turn

- `resume`: the spec. It takes an optional `agentId`, and its text form accepts only `--agent <id>`;
  any other argument refuses with `REFUSAL_RESUME_TEXT`.
- `resumeNow({point, inboxId, append})`: append one `resume-marked` event for a resumable point, or
  refuse with the point's own sentence.
- `resumeMarkedDraft({point, inboxId})`: the marker draft of a clean or tool-interrupted point.
- `REFUSAL_RESUME_AGENT`: what `/resume --agent` answers for an id this session does not have.

### Refusals

- `REFUSAL_RENAME_NO_SUGGESTION`: what a bare `/rename` answers when no name comes back.
- `REFUSAL_RESIZE_USAGE`: what `/resize` answers with arguments it cannot read.
- `REFUSAL_NO_MODEL`, `REFUSAL_EMPTY_SUMMARY`, `REFUSAL_SUMMARY_FAILED`: the summarise sentences.

## Usage

```ts
import { composeCommands, ECommandSource, entryOf } from '@dltech/atlas-commands'
import { nativeCommandHandlers, nativeCommands } from '@dltech/atlas-native-commands'

const commands = composeCommands(nativeCommands)
const handlers = new Map(nativeCommandHandlers)
const builtinEntries = nativeCommands.map((command) =>
  entryOf({ command, source: ECommandSource.Builtin }),
)
```

Add the commands of the plugins to `commands`, and their pod handlers to `handlers`.

## Rules

- Register a holder handler under `command.inboxKind`. Register a control handler under
  `command.spec.name`. The two maps never mix.
- `rewind`, `summarise`, `rotate` and `resume` change the event log of the session. They run in the
  host. `rewind` and `summarise` refuse a sequence number that names no message.
- `summarise` and `rotate` set `atStepBoundary`, so one sent during a turn runs at that turn's next
  step boundary once none of its tool calls is unanswered. `rewind` and `resume` wait for the turn to
  end.

## See also

- `docs/architecture.md`
- `docs/decisions/0019-v2-package-map.md`
- `packages/commands/README.md` for the `CommandSpec` contract.
