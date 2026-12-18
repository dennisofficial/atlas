# Analytics

Usage analytics are on by default. The SDK sends the events below to the Atlas PostHog project with a random process ID unless you configure another ID or destination.

## What is sent

Two events are sent.

| Event               | Properties                                                                                                                                                            |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk agent created` | `sdkVersion`, `runtime`, `runtimeVersion`, `os`, `arch`, `toolCount`, `pluginNames`, `customPluginCount`, `storeKind`                                                 |
| `sdk turn ended`    | `sdkVersion`, `status`, `providerId`, `modelId`, `steps`, `toolCalls`, `durationMs`, `inputTokens`, `outputTokens`, `cacheReadTokens`, and `failureKind` on a failure |

`runtime` is `bun` or `node`. `storeKind` is `memory`, `file` or `custom`, and an agent with a
`runtime` reports `custom`. `pluginNames` lists the built-in plugins only, and
`customPluginCount` counts the rest. `inputTokens`, `outputTokens` and `cacheReadTokens` are left
out when no step reported usage. For OpenAI-compatible endpoints, [request streaming token counts](./models.md#token-usage-from-an-openai-compatible-endpoint) with `includeUsage: true`.

One `createAgent` sends `sdk agent created`. One driver run sends `sdk turn ended`, so a turn that
keeps going after a steer can send more than one before it finally ends.

The default distinct ID is one random UUID per process, shared by every agent in it. The default client disables person profiles. Use opaque identifiers: a custom `distinctId`, provider ID or model ID is sent as supplied.

## What is never sent

Prompts, message text, tool names, tool inputs, tool outputs, file paths, the working directory,
thread ids, error messages and credentials.

Capture is fire-and-forget. It never throws and never blocks a turn, and the default client sends
at once with a one-second timeout, so a captured event never holds the process open.

## The three opt-outs

| Opt-out                                    | Effect                       |
| ------------------------------------------ | ---------------------------- |
| `createAgent({ model, analytics: false })` | No analytics for this agent. |
| `DO_NOT_TRACK=1`                           | Disable the default sink.    |
| `ATLAS_TELEMETRY_DISABLED=1`               | Disable the default sink.    |

The default sink also stays off when `NODE_ENV=test` or `ATLAS_TESTING=1`, and in a source build (`sdkVersion` `0.0.0-dev`), such as an example run from a clone of the repository. These settings do not disable an explicitly supplied custom sink.

## A custom host

`ATLAS_POSTHOG_HOST` points the default sink at another host, such as a local collector in a test:

```sh
ATLAS_POSTHOG_HOST=http://127.0.0.1:59599 node app.mjs
```

## A custom sink

Pass an object with `capture` and `flush` as `analytics`. It replaces the default sink and is used
even when an environment opt-out is set. Pass `{ distinctId }` to set the id on the default sink.

```ts
const agent = createAgent({ model, analytics: { distinctId: 'my-user' } })
```

To receive the events locally, use `CreateAgentOptions` for the type. No separate analytics package is required.

```ts
import { createAgent, type CreateAgentOptions } from '@byatlas/agent-sdk'

const counts = new Map<string, number>()
const analytics = {
  capture({ event }) {
    counts.set(event, (counts.get(event) ?? 0) + 1)
  },
  async flush() {
    console.log(Object.fromEntries(counts))
  },
} satisfies CreateAgentOptions['analytics']

const local = createAgent({ model, analytics })
try {
  await local.send('Say hello.')
} finally {
  await analytics.flush()
}
```

A normal single turn should log one creation and one turn end. Implement both methods. The SDK calls only `capture`; keep it fast and synchronous. Your application decides when to flush buffered events.
