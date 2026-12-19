# Guide: keep secrets out of the store and the screen

A coding agent reads a token from the environment, prints a URL with a password in it, or echoes a command that carries a key. The thread stores the text, the UI draws it and the wire copies it to another machine. Deleting it afterwards is too late.

Redaction rewrites the value on the way in. One redactor serves three places: the thread store, the UI stream and the in-process adapter. It is a plain function, so the rule is yours.

## Turn it on

`createAgent({ redact })` applies the redactor to every assistant text part, reasoning part, tool input, tool output, and the user's text before the row is written. The stored thread, `restoreChat`, `history`, the live events and the adapter stream all see the rewritten value.

```ts
import { createAgent, redactSecrets } from '@byatlas/agent-sdk'

const agent = createAgent({
  model,
  redact: redactSecrets({ values: [process.env.GITHUB_TOKEN ?? ''] }),
})
```

`redactSecrets` removes the exact values you name and the common credential shapes: GitHub tokens, AWS access keys, JWTs, bearer headers, `sk-` keys, Google API keys, a password inside a URL and a private key block. A value of eight characters or more is replaced wherever it appears; a shorter value only as a whole token. A long number is replaced; a short number, such as a project id, is left alone.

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

## Check it yourself

Run the example with a token in the environment. It sends one turn whose tool input and output both carry the token:

```sh
bun add @byatlas/agent-sdk ai@7 @ai-sdk/openai-compatible zod@4
cp node_modules/@byatlas/agent-sdk/examples/redaction.ts .
GITHUB_TOKEN=ghp_example bun redaction.ts
```

The printed chunks contain `[secret removed]` and no part of the token. Then call `agent.history()` in your own script and search the JSON: the row holds the placeholder, not the secret.

The rule is a pattern, not a proof. A secret with no recognisable shape and no named value gets through. Name every secret you know, and treat the store as sensitive anyway.

## See a working example

[Open the complete redaction example](../examples/redaction.ts). It builds an agent whose tool echoes a token, then reads the stored thread and the stream.
