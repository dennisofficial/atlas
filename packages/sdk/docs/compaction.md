# Compaction

A long conversation does not fit the model's context window. A chat app that runs for hours, a coding agent that reads many files and a worker that keeps a thread for weeks all reach the limit.

Atlas compacts by default. When the next request would use 90% of the model's context window, it summarizes the older turns, keeps the recent ones word for word, and continues. You do not configure it.

## What it does

The SDK runs the turn's conversation as a thread. Before a model step, it measures the request against the model's context window. Over the threshold, it asks the model to summarize the thread up to that point, writes the summary into the record, and rebuilds the request from it.
- The summary separates completed work and decisions from what remains, and keeps the identifiers, paths, constraints and preferences needed to continue.
- The recent turns stay beside the summary: up to 20,000 tokens, or half the threshold when that is smaller.
- Tool results in the kept turns are shortened to 2,000 characters. User and assistant prose is never shortened, and the summary reads it in full.

The model writes the summary with the same model the turn uses, as a separate call. The summary is a stored event, so a conversation that continues after a restart still reads it. A transcript longer than one call is summarized in chunks: each call sees the summary so far and the next chunk only, so the request does not grow with the transcript. A later compaction reads the earlier summary and the turns since, then writes one newer summary that replaces the older one in the request. A thread that compacts repeatedly never carries two summaries at once. The summary's tokens and cost are part of `result.spend`.

## Tune or turn it off

Pass `compaction` to change the three numbers, or `false` to leave the thread alone. The option is a `CompactionOptions`.

```ts
import { createAgent } from '@byatlas/agent-sdk'

const agent = createAgent({
  model,
  tools,
  compaction: { threshold: 0.75, keepRecentTokens: 12_000, toolResultChars: 1_500 },
})

const roomy = createAgent({ model, tools, compaction: false })
```

| Setting            | Default | What it does                                                   |
| ------------------ | ------- | -------------------------------------------------------------- |
| `threshold`        | `0.9`   | The fraction of the context window at which compaction starts. |
| `keepRecentTokens` | `20000` | Recent tokens kept word for word beside the summary.           |
| `toolResultChars`  | `2000`  | Characters a kept tool result may spend.                       |

Compaction runs only when the model reports a context window. A custom model port without a `contextWindow` in its traits is never compacted, because the SDK cannot measure the request against a limit it does not know.

## Supply your own

Pass `contextRelief` to replace the default entirely. It receives the projected token count and the window, and decides whether to hold, to nudge or to rotate.

```ts
const agent = createAgent({
  model,
  tools,
  contextRelief: {
    decide: () => ({ kind: 'hold' }),
    relieve: async () => 'held',
  },
})
```

A `rotate` choice must write something that replaces the older turns, usually a `history-compacted` event, or the next step sees the same conversation again.

## Check it

Run a thread long enough to pass the threshold, then ask for something only the early turns said. If the agent still answers with it, the summary carried it.

The default is `DefaultCompaction`, which reads `CompactionSettings`. The values in `DEFAULT_COMPACTION` are the ones in the table above, so `createAgent({ compaction: {} })` and no `compaction` option behave the same. When `output` is set, the finish tool the SDK adds is named `FINAL_ANSWER_TOOL_NAME`. A thread that compacts twice replaces its first summary with a newer one, because the summary prompt reads the earlier summary as part of the thread.

See a working example: [`examples/compaction.ts`](../examples/compaction.ts).
