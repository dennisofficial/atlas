# Analytics

Anonymous usage analytics are on by default. They go to the Atlas PostHog project. Nothing they
carry identifies a person or a machine.

## What is sent

Two events are sent.

| Event               | Properties                                                                                                                                                            |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk agent created` | `sdkVersion`, `runtime`, `runtimeVersion`, `os`, `arch`, `toolCount`, `pluginNames`, `customPluginCount`, `storeKind`                                                 |
| `sdk turn ended`    | `sdkVersion`, `status`, `providerId`, `modelId`, `steps`, `toolCalls`, `durationMs`, `inputTokens`, `outputTokens`, `cacheReadTokens`, and `failureKind` on a failure |

The distinct id is one random UUID per process, shared by every agent in it. PostHog builds no
person profile.

## What is never sent

Prompts, message text, tool names, tool inputs, tool outputs, file paths, the working directory,
thread ids, error messages and credentials.

Capture is fire-and-forget. It never throws and never blocks a turn.

## The three opt-outs

| Opt-out                                    | Effect                        |
| ------------------------------------------ | ----------------------------- |
| `createAgent({ model, analytics: false })` | No analytics for this agent.  |
| `DO_NOT_TRACK=1`                           | No analytics for the process. |
| `ATLAS_TELEMETRY_DISABLED=1`               | No analytics for the process. |

The two environment variables win over the default sink. Analytics are also off when `NODE_ENV` is
`test` or `ATLAS_TESTING=1`, so a test never reaches PostHog.

## A custom sink

Pass an object with `capture` and `flush` as `analytics`. It replaces the default sink and is used
even when an environment opt-out is set. Pass `{ distinctId }` to set the id on the default sink.

```ts
const agent = createAgent({ model, analytics: { distinctId: 'my-user' } })
```

A custom sink implements `ProductAnalytics` from `@dltech/atlas-observability`: `capture({ userId, event, properties })` and `flush()`.
