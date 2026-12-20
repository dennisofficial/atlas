# Guide: keep secrets out of the store and the screen

A coding agent reads a token from the environment, prints a URL with a password in it, or echoes a command that carries a key. The thread stores the text, the UI draws it and the wire copies it to another machine. Deleting it afterwards is too late.

Redaction rewrites the value on the way in. One redactor serves three places: the thread store, the UI stream and the in-process adapter. It is a plain function, so the rule is yours.

Every string field of every event kind passes through it, at any depth, except two groups named below: the ids the SDK or the caller owns and the fixed protocol values such as a finish reason. A command, a file path in a `context-loaded` key, the `cwd`, branch name and remote url of `location-changed`, a service or preview url, a label and an error message are all rewritten. The per-kind tables of the [event policy](./remote.md#decide-what-leaves-the-vm) say what a kind carries, so a kind added later is still covered. A user field that the event schema constrains is a plain string in the schema, so a rewrite always fits. The redactor sees each string on its own, with the `RedactContext` kind and tool name, and the event keeps its shape.

A structured tool input, a failure's own fields and an MCP tool name are walked the same way; none of them is passed to the redactor as a whole object. The operational copy still keeps the tool name and input for the loop, and every outward read, such as `history()`, `uiMessagesOf`, `toUIMessageStream` and a pending approval, rewrites the name and the input. A value nested deeper than 32 levels is replaced with `[truncated]`, so a redactor never sees it raw either.

## Turn it on

`createAgent({ redact })` applies the redactor before a value is written and before it leaves the process. That covers assistant text, reasoning, user text, tool output, error messages, denial and approval reasons.

There is one deliberate exception. The loop keeps the **tool call input raw** in the operational record, because the tool runs from that input and a restart or an approval replays it. Every read rewrites it: `history()`, `lastText()`, `snapshot()`, `agent.events()` and `agent.on()`, `restoreChat`, `toUIMessageStream`, the in-process adapter stream, the remote sink, the chat bridge and a chat approval card. The record keeps it raw; everything else is redacted once, when it is written, and a read never redacts a stored field a second time. See [limits](./limits.md) for why the record keeps it.

`restoreChat` takes the same `redact` option as `toUIMessageStream` and `uiMessagesOf`, and rewrites the projected messages and the pending approval, so a page drawn from stored rows hides the same values as the live stream.

```ts
import { createAgent, redactSecrets } from '@byatlas/agent-sdk'

const agent = createAgent({
  model,
  redact: redactSecrets({ values: [process.env.GITHUB_TOKEN ?? ''] }),
})
```

`redactSecrets` removes the exact values you name and the common credential shapes: GitHub tokens, AWS access keys, JWTs, bearer headers, `sk-` keys, Google API keys, a password inside a URL and a private key block. A value of eight characters or more is replaced wherever it appears; a shorter value only as a whole token. A long number is replaced; a short number, such as a project id, is left alone. The placeholder is `[redacted]`; pass `placeholder` to print something else.

A streamed delta is held back until the trailing token can no longer grow into a secret. `ghp_` in one delta and the rest of the token in the next still match, and the held text is released at the end of the block, the step or the turn. An interrupted, aborted or failed turn releases it too, so the tail is never lost. Every stream does this: the exported event stream, the UI stream, the adapter stream, the chat reply and the remote sink. A consumer never sees a partial secret while it streams.

```ts
for await (const event of agent.events()) {
  console.log(JSON.stringify(event))
}
```

The loop above prints the redacted stream, not the raw one. Internal consumers keep the operational values; a public listener does not.

The helper `redactValues` is the short form: give it the list of values. `SECRET_PATTERNS` lists the built-in shapes, which you can extend with `patterns`. The options object is `RedactSecretsOptions`, and each entry in `patterns` is a `SecretPattern`.

```ts
const redact = redactSecrets({
  values: [process.env.STRIPE_KEY ?? ''],
  patterns: [{ pattern: /acct_[A-Za-z0-9]{12}/g, replacement: '[account]' }],
  placeholder: '[secret removed]',
})
```

## The signature

`Redact` takes the value and a `RedactContext`, and returns the value to keep. Write your own when a pattern is not enough: one that keeps the last four characters of a key, or one that replaces a customer name.

```ts
import type { Redact } from '@byatlas/agent-sdk'

const redact: Redact = (value, { kind, toolName }) => {
  if (typeof value !== 'string') return value
  if (kind === 'tool-output' && toolName === 'bash') return value.replace(/token=\S+/g, 'token=***')
  return value
}
```

`RedactKind` is `text`, `reasoning`, `tool-input` or `tool-output`. `RedactContext` also carries the tool name, so a rule can apply to one tool. `noRedaction` returns every value unchanged and is what the agent uses when you pass nothing.

The redactor never sees an id field: `id`, `seq`, `callId`, `runId`, `threadId`, `requestId` and the other ids stay exactly as they were. A rule that rewrites every string therefore keeps the call id on `tool-called`, `tool-dispatched` and `tool-result`, so the call stays paired with its result and the turn still completes.

An id is a key, never a place for content. The `threadId` you pass to `createAgent` and the `requestId` you send with a message stay unredacted, because a thread lookup and an inbox match depend on them. Put no secret and no user data in an id: the redactor will not remove it.

A field whose schema fixes its value, such as a `type`, a finish reason or a row status, never reaches the redactor. The SDK derives that set from the event schemas, so a new kind and a new fixed field are covered without a list to edit. A field that holds user data is a plain string, and the redactor's value is kept even when it is empty. Nothing is ever put back.

## Redact what is already stored

A thread that ran before redaction still holds the secret. Apply a redactor when you replay it:

```ts
import { toUIMessageStream, redactSecrets } from '@byatlas/agent-sdk'

const rows = (await agent.snapshot?.())?.rows ?? []
const stream = toUIMessageStream(rows, {
  includeToolResults: true,
  redact: redactSecrets({ values: [process.env.GITHUB_TOKEN ?? ''] }),
})
```

The same option works on a live stream. It is the last gate before the wire, so a stored value that predates the policy still never reaches the page. Redacting a stored thread does not rewrite the rows; a new turn with `createAgent({ redact })` keeps them clean from then on.

The redactor you pass here receives a plain string for text, the same contract as everywhere else. A redactor written as `(value) => typeof value === 'string' ? … : value` works unchanged.

## Spans and telemetry

The SDK's OpenTelemetry spans carry metadata, not content: a provider, a model, a tool name, token counts. A failed model call also records its message, so with `redact` set the exception message, its stack trace and the span status message pass through the redactor before the span is exported.

The AI SDK `telemetry` option is a second exporter and it carries the raw prompt and reply. When you pass `redact`, the SDK sets `recordInputs` and `recordOutputs` to `false` on that option, so the integration sees the call and its usage but no content. It does this whether you pass the option or register the integration globally with `registerTelemetry`. Set either one back to `true` only when your exporter may hold the raw content.

```ts
const agent = createAgent({
  model,
  redact: redactSecrets({ values: [process.env.GITHUB_TOKEN ?? ''] }),
  telemetry: { isEnabled: true },
})
```

The AI SDK spans still arrive. They carry no secret. See [Telemetry](./telemetry.md).

## Check it yourself

Run the example with a token in the environment. It sends one turn whose tool input and output both carry the token:

```sh
bun add @byatlas/agent-sdk ai@7 @ai-sdk/openai-compatible zod@4
cp node_modules/@byatlas/agent-sdk/examples/redaction.ts .
GITHUB_TOKEN=ghp_example bun redaction.ts
```

The printed chunks contain `[secret removed]` and no part of the token, because the example passes `placeholder: '[secret removed]'` for the stream; a redactor with no placeholder prints `[redacted]`. Then call `agent.history()` in your own script and search the JSON: the row holds the placeholder, not the secret. Search the raw store rows as well: the `tool-called` row keeps the token for the loop, and a `history()` call rewrites it on the way out.

The rule is a pattern, not a proof. A secret with no recognisable shape and no named value gets through. Name every secret you know, and treat the store as sensitive anyway.

## See a working example

[Open the complete redaction example](../examples/redaction.ts). It builds an agent whose tool echoes a token, then reads the stored thread and the stream.
