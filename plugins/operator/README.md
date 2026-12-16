# @dltech/atlas-plugin-operator

Asks the operator for a value that only they have. The `operator_input` tool writes the answer to a file, and the `operator_shell_input` tool types the answer into the stdin of a background shell. The call parks until the operator answers or cancels.

## Owns

- The two tools `operator_input` and `operator_shell_input`.
- The request schema: the `input` kind and the `shell` kind.
- The legacy events `operator-input-asked` and `operator-input-settled`, which only a replay of an
  older log lists.
- The transcript fold that pairs the ask with its outcome and draws the card.
- The answer payload that the client posts back: a sealed value, or a cancel.

## Does not own

- The delivery of the answer to the parked call. `apps/api` owns the request registry and the inbox row.
- The card that the operator taps. Each client draws it from the transcript entry.
- The encryption of the value. The API supplies `seal` and reads the value from the file.

## Entry points

| Import                                  | Use it for                                                                                                |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `@dltech/atlas-plugin-operator/core`    | The tool names, the request and outcome schemas, the two event schemas and the result texts.              |
| `@dltech/atlas-plugin-operator/pod`     | `operatorPod`: the two tools and the prompt fragment.                                                     |
| `@dltech/atlas-plugin-operator/control` | `operatorControl`: an empty control slot.                                                                 |
| `@dltech/atlas-plugin-operator/client`  | `operatorClient`, the request fold, the pending selector, the answer receipt and the shared request copy. |

## Capabilities

### Ask the operator

- `OPERATOR_INPUT_TOOL` and `OPERATOR_SHELL_INPUT_TOOL` name the two tools. `OPERATOR_TOOL_NAMES` in
  the core tier and `OPERATOR_TOOLS` in the pod tier hold both.
- `OperatorInputTool` and `OperatorShellInputTool`: the tool classes themselves, from the pod
  tier.
- `EOperatorRequestKind`: the `input` and `shell` kinds. `operatorRequestSchema` is the request that the pod records. The `input` kind holds a prompt; the `shell` kind adds a `shellId`.

### Read the outcome

- `EOperatorRequestOutcome`: `delivered`, `cancelled`, `abandoned`, `expired` or `failed`.
- `deliveredTextOf(args)`, `refusalTextOf(reason)` and `parkedTextOf()`: the model text for a delivered value, for a refusal and for a parked call.
- `operatorAnswerPayloadSchema`: the payload that comes back, either `{ callId, sealedValue }` or `{ callId, cancel: true }`.

## Plugin contributions

### Pod tier (`operatorPod`)

| Kind       | Name                   | What it adds                                                                                                                                         |
| ---------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tool       | `operator_input`       | Asks for a value and writes the answer to a file under `$ATLAS_SESSION_DIR/requests`.                                                                |
| Tool       | `operator_shell_input` | Asks for a value and types it into the stdin of the named shell.                                                                                     |
| Prompt     | `operator.input`       | Directs the main thread to request credentials with `operator_input` or `operator_shell_input`, never in chat. It prohibits disclosure of the value. |
| Child deny | both tools             | A sub-agent cannot ask. It asks the parent thread to run the login.                                                                                  |

Both tools are immediately callable, so the model can ask on any turn.

### Core tier (`operatorCoreSlots`)

No code records these two events. The ask card and the pending request come from the tool call and
its result.

| Kind  | Name                     | What it adds                            |
| ----- | ------------------------ | --------------------------------------- |
| Event | `operator-input-asked`   | A question that an older log recorded.  |
| Event | `operator-input-settled` | The outcome that an older log recorded. |

### Client tier (`operatorClient`)

| Kind       | Name                     | What it adds                                          |
| ---------- | ------------------------ | ----------------------------------------------------- |
| Entry fold | `operatorRequestEntries` | Draws the ask card and its outcome in the transcript. |

`operatorClient` has no event hook.

### Show and answer a request

- `requestEntriesAt({ events })`: every request entry in the events, keyed by the id of its
  parked event.
- `pendingOperatorRequestOf({ events })`: the earliest request still pending, or null. Every surface shows that one; each answer closes its own call.
- `settledRequestTitleOf(state)`: the one-line title of a settled request, such as `The operator answered`.
- `answerRefusalOf({ status, reason })`: the sentence a surface shows when the answer was refused, from the HTTP status and any readable reason the host gave, and never a wire code. A blank or serialized reason falls back to the status copy.
- `answerLengthErrorOf({ length, limit })`: the sentence a surface shows when the answer is longer than the limit, naming the actual length, the limit and the correction. It returns `undefined` at or below the limit, so a surface refuses an oversized answer before it reaches the host.
- `answerReceiptOf({ events, callId })`: the first `input-posted` answer the host logged for the call, or null. A surface shows the answer as received from it, so the state survives a remount.
- `EAnswerProgress`, `answerProgressTextOf({ progress, sandboxWaking })` and `answerProgressLabelOf(progress)`: the shared posting, sent and received copy, long and short. `answerWaitTextOf({ sandboxWaking })` is the received text.
- `OPERATOR_ANSWER_POST_TIMEOUT_MS`: the deadline a surface puts on the answer and cancel post.

### Control tier (`operatorControl`)

Empty. The plugin has no control hook and no control command.

## Usage

```ts
import { operatorClient } from '@dltech/atlas-plugin-operator/client'
import { operatorControl } from '@dltech/atlas-plugin-operator/control'
import { operatorCoreSlots } from '@dltech/atlas-plugin-operator/core'
import { operatorPod } from '@dltech/atlas-plugin-operator/pod'
import { definePlugin } from '@dltech/atlas-plugin-sdk'

definePlugin({
  name: 'operator',
  ...operatorCoreSlots,
  pod: operatorPod,
  control: operatorControl,
  client: operatorClient,
  transport: 'none',
})
```

## Rules

- The value never enters the transcript. `operator_input` returns the path of a file; read the value from that file and pass it to the command.
- The file is mode 0600. Do not copy the value into a command line, a message or a file of your own.
- Start the CLI with `bash` and `input` set to true before `operator_shell_input`. `input` runs it in the background. A shell that is gone makes the call fail.
- The call parks with no deadline. The turn resumes when the operator answers, cancels, or the session stops.
- Import `@dltech/atlas-plugin-operator/pod` in the pod only.

## See also

- [The v2 package map](../../docs/decisions/0019-v2-package-map.md)
- [`packages/plugin-sdk/src/slots.ts`](../../packages/plugin-sdk/src/slots.ts)
