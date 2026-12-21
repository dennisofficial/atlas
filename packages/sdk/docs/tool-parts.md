# Guide: draw tool calls

A tool call reaches a UI in two shapes. A live turn streams AI SDK parts: `type: 'tool-bash'`, `input`, `output`, a state. A saved thread holds `tool-called` and `tool-result` rows: `name`, `input`, `output`, plus the log envelope. Every page that draws a call writes the same two readers, and they drift: one reads `path`, another `file_path`, a third reads a stored row as a live part and shows `undefined`.

The SDK exports one reader for both. Each check narrows the part or the row to the tool you name and proves its shape at runtime, so a renderer switches on the tool once and then reads `input` and `output` with no casts.

These readers give you the data. For a full row, with open state, a typed target and measure, an approval card and a diff body, use the [headless parts](./headless.md). They read AI SDK messages through the same adapter, so a withheld input, an envelope and an approval id behave the same in both entries.

## Narrow a part to its tool

`isToolPart` takes the value and the tool name. It is a type guard: after it, the value is a `ToolPartOf<'bash'>`, and `input` and `output` have the types the tool schema declares. Pass a third argument to name the state you want. The guard then narrows to that one state too, so a completed call reads a complete input and an output with no check of its own.

Import the readers from `@byatlas/agent-sdk/tool-parts`. That entry reaches no Node builtin, so a Next.js client component can import it; the package root pulls in `node:fs` and `node:path` and cannot.

```ts
import { isToolPart } from '@byatlas/agent-sdk/tool-parts'

for (const part of message.parts) {
  if (isToolPart(part, 'bash', { state: 'output-available' })) {
    console.log(part.input.command, part.output.exitCode)
  }
}
```

Without the state, `ToolPartOf` keeps the AI SDK state union: `input` may still be streaming, and an `output-error` part carries `errorText` instead of an output.

It checks the shape, not only the name: the call id must be a string, the state must be one the AI SDK uses, the input must parse with the bash schema and the output with its output shape. A part named `bash` with a `path` input is not a bash part, so a bug shows as no render instead of a crash deep in the card.

`isToolEvent` is the same guard for storage. It accepts a `tool-called` row, or a successful `tool-result` row, and narrows to `ToolCalledOf` or `ToolResultOf`, both members of `ToolEventOf`. A stored input that leaves out a schema default is normalised in place, so the narrowed type can read the default. The defaults are read from the schema, not copied.

A failed result has no output, so it has its own reader. `isToolFailure(row, name)` narrows a `tool-result` row that carries an error message and no output. `ToolResultOf` never promises an output on that row.

```ts
import { isToolEvent, isToolFailure } from '@byatlas/agent-sdk/tool-parts'

for (const row of rows) {
  if (isToolEvent(row, 'read') && row.type === 'tool-result') console.log(row.output.path)
  else if (isToolFailure(row, 'read')) console.log(row.error.message)
}
```

`isToolEvent` and `isToolFailure` take the row itself. A legacy remote event that wraps a row in `{ type: 'event', event }` goes through `toolEventOf(value, name)`, which unwraps it and returns the validated row, or `undefined`. The matching types are `ToolEventOf`, `ToolResultOf`, `ToolFailureOf`, `AnyToolEventOf` and `WrappedToolEventOf`: the last two name a row that may have failed and the envelope around one.

```ts
import { toolEventOf } from '@byatlas/agent-sdk/tool-parts'

const row = toolEventOf(event, 'read')
if (row?.type === 'tool-result' && row.error === undefined) console.log(row.output.path)
```

## Name the tool shapes once

`ToolName` lists the tools these readers cover: bash, read, write, edit, multi_edit, grep, glob, web_search, web_fetch, agent_spawn and final_answer. `ToolTypes` maps each name to its input and output, and `ToolInputOf` and `ToolOutputOf` read one side: `ToolInputOf<'bash'>`, `ToolOutputOf<'read'>`.

The input types come from the schemas the tools themselves validate with, so they cannot drift: `BashInput`, `ReadInput`, `WriteInput`, `EditInput`, `MultiEditInput`, `GrepInput`, `GlobInput`, `WebSearchInput`, `WebFetchInput` and `AgentSpawnInput`. The finish call takes your own output schema, so `FinalAnswerInput` stays `unknown`. The approval fields of a part are `ToolApprovalPart`.

An output is a runtime object the tool returns, so its type is declared next to the tool: `ToolOutputOf<'read'>` is the text, image or document shape, and `ToolOutputOf<'bash'>` is the foreground shape, with `exitCode`, `stdout`, `stderr` and `truncated`. The prebuilt bash runs in the foreground only, so the background and still-running arms of Atlas Cloud's shell have no part here. Use the map instead of copying a field list into your page.

The prebuilt bash and file tools return that structured output from `execute`, and the model still reads the same prose it read before. The output carries that prose in a plain `modelText` field, so a JSON round trip of an AI SDK UI message keeps it. `ToolOutputOf` therefore includes `modelText?: string`; it is optional because a stored row the Atlas loop wrote keeps the prose in the row's own `modelText` field instead.

Pass the same tools to the conversion, or the model receives the serialized output object, such as `{"command":"printf one","exitCode":0,"stdout":"one"}`, instead of `one`. Only the tool's `toModelOutput` produces the prose, and the AI SDK reads it from the `tools` you give it.

```ts
import { convertToModelMessages } from 'ai'

const modelMessages = await convertToModelMessages(messages, { tools })
```

Calling `execute` directly now returns the object instead of a string: `output.exitCode`, not a sentence that contains the code. Passing the tools to `createAgent`, or to the AI SDK, keeps the model-facing text unchanged.

A prebuilt tool caps its own output, and each cap is a field on the output rather than a cut in the transport: `bash` keeps the last 30,000 characters and sets `truncated: true`, `read` returns at most 2,000 lines, `grep` 250 matches. A remote sink's egress cut is separate and later: `isTruncated` and `truncationOf` from `@byatlas/agent-sdk/tool-parts` answer for that one, so read `output.truncated` for the tool's cap and `isTruncated(output)` for a cut on the wire.

`output-error` is the AI SDK's state for a tool that ran and failed: its `input` is a complete input or nothing. `isToolPart` validates a present input with the tool schema, so after the guard `part.input.path` is a string, not half an input.

## Title a call in one line

`toolTitleOf` reads what a person recognises: the bash command, the file path, the grep or glob pattern, the fetch url, the search query or the sub-agent brief. An MCP call reads as its server and tool, `mcp__github__search_code` becomes "github search_code", and an unknown tool reads as its own name.

```ts
import { toolTitleOf } from '@byatlas/agent-sdk/tool-parts'

const title = toolTitleOf(part) // "bun test --coverage"
```

The title follows the event policy. A withheld input has no title to read, so it gives the generic tool name; a summarised input gives the summary. One function covers a live part and a stored row, so a reload and a live turn show the same line.

`toolGroupSummaryOf` adds up a whole group, for a collapsed card: "ran 3 commands, read 1 file, edited 1 file, 1 failed". It counts each action once, even when a stored call and its result are both in the list, uses singulars, leaves out the finish call and counts any other tool as a tool call.

```ts
import { toolGroupSummaryOf } from '@byatlas/agent-sdk/tool-parts'

const summary = toolGroupSummaryOf(parts)
```

## Read an edit as lines

An edit result and a `write` result carry a unified diff, and `write` draws a new file as every line added and an overwrite against the file it replaced. `parseUnifiedDiff` returns its hunks: `UnifiedDiffHunk` holds the start and count on each side, and `UnifiedDiffLine` holds each line with its `kind`, its text without the marker, and its `oldLine` or `newLine`. `EUnifiedDiffLine` names the three kinds, and `UnifiedDiffLineKind` is their string union, so a renderer can switch on `'added'` and keep type safety.

```ts
import { EUnifiedDiffLine, parseUnifiedDiff } from '@byatlas/agent-sdk/tool-parts'

for (const hunk of parseUnifiedDiff(result.diff)) {
  for (const line of hunk.lines) {
    const tone =
      line.kind === EUnifiedDiffLine.Added ? 'green' : line.kind === 'removed' ? 'red' : 'plain'
    draw({ tone, text: line.text, at: line.newLine ?? line.oldLine })
  }
}
```

The parser reads the same diff `renderUnifiedDiff` writes, including several hunks and the no-newline marker, which is not a line and is skipped. It ignores the header, so a diff with no change returns no hunks.

## Check the result

Pass one live part and one stored row for the same call to `toolTitleOf`; the titles match. Pass a part with the right name and a wrong input to `isToolPart`; it returns false. Parse the diff of an edit or a write and count the added lines against the file the tool changed.

## See a working example

[`examples/tool-parts.ts`](../examples/tool-parts.ts) narrows a bash part, reads a stored call, titles a group and turns a diff into marked lines.
