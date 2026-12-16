# Storage

The agent stores its thread in an `EventStore`. The default store keeps the log in memory. Use a
file store to persist threads, or write your own store.

A store holds the thread log. It does not queue work, schedule a worker, or fence a second writer.
For a worker that can die between steps, use a [durable runtime](./durable.md) instead.

|                       | `inMemoryStore` / `fileStore` | `sqliteRuntime` / `postgresRuntime` |
| --------------------- | ----------------------------- | ----------------------------------- |
| Thread history        | yes                           | yes                                 |
| Durable inbox         | no                            | yes                                 |
| One writer per thread | no                            | lease                               |
| Scheduling            | none                          | none                                |
| Exactly-once effects  | no                            | no                                  |

## inMemoryStore

`inMemoryStore()` is the default. The log lives until the process exits.

```ts
import { createAgent, inMemoryStore } from '@byatlas/agent-sdk'

const agent = createAgent({ model, store: inMemoryStore() })
```

## fileStore

`fileStore(directory)` writes one append-only JSONL file per thread. A second agent over the same
directory with the same `threadId` resumes the thread. The store creates the directory on its first
write. One file holds one thread, named from the URL-encoded `threadId`: `demo.jsonl` for `demo`,
`pr-123.jsonl` for `pr-123`. A row per line, in commit order.

A store has no inbox, so `agent.enqueue()` rejects with `enqueue requires a durable runtime`. Use
`send()` to write a message with a store.

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { createAgent, fileStore } from '@byatlas/agent-sdk'

const store = fileStore('./threads')

const first = createAgent({ model: anthropic('claude-opus-4-5'), store, threadId: 'demo' })
await first.send('Remember that my name is Ada.')

const resumed = createAgent({ model: anthropic('claude-opus-4-5'), store, threadId: 'demo' })
console.log(await resumed.lastText())
```

A malformed JSON line does not stop the load. `history()` skips rows that match neither a core event nor a registered plugin schema.

Check what a thread has written before you resume it:

```sh
wc -l threads/demo.jsonl
tail -n 1 threads/demo.jsonl
```

One line is one committed event. `history()` reads the same rows through the event schema, so it
shows only the rows the SDK could parse.

Keep one live writer per file. Each `fileStore` instance serializes its own appends for a thread. Separate instances can interleave, even in the same process. If the process dies before an append, the next worker cannot recover that step from the log.

## History, last text and status

- `await agent.history()` returns committed record events in order. It computes `prevHash` as it reads. The stored rows don’t need a hash, and this is not an integrity check on the store.
- `await agent.lastText()` returns the last assistant text, or `undefined` when the thread has none.
- `await agent.status()` reports what this process knows. A second agent can infer a pending approval or unfinished work from the rows it loads, but cannot tell whether another process is still running. Use a [durable runtime](./durable.md) for cross-process status.

## Resume restores the conversation, not the configuration

The store keeps the messages, not the agent's setup. On resume, pass the same `createAgent` options
again: the `systemPrompt`, the `tools`, the model, the plugins. Build the agent from one function so
a resume cannot drift from the first run. A durable runtime follows the same rule: it stores the
thread and the lease, not the model, the tools or the workspace.

```ts
const build = (store: EventStore) =>
  createAgent({
    model: anthropic('claude-opus-4-5'),
    systemPrompt: 'You are a careful engineer.',
    tools: { ...fileTools({ root: process.cwd() }) },
    store,
    threadId: 'demo',
  })

await build(store).send('Remember that my name is Ada.')
console.log(await build(store).lastText())
```

## Many threads in one store

A store holds many threads. The `threadId` selects the thread, so pass the same store to every
agent and give each thread its own `threadId`. The default `threadId` is `main`.

## Write a custom store

An `EventStore` has two methods and an optional `kind` label.

```ts
import type { EventStore } from '@byatlas/agent-sdk'

const store: EventStore = {
  kind: 'custom',
  load: async (threadId) => rowsFor(threadId),
  append: async ({ threadId, events }) => save(threadId, events),
}
```

| Member   | Contract                                                                          |
| -------- | --------------------------------------------------------------------------------- |
| `load`   | Return every stored row for the thread, in append order. Return `[]` if none.     |
| `append` | Store the rows for the thread in order. Do not reorder or drop rows.              |
| `kind`   | Optional label: `memory`, `file` or `custom`. Used for the analytics `storeKind`. |

The SDK calls `append` with batches of `StoredEvent` rows during a turn. Each row combines a core or plugin event body with a stamp (including `threadId`, `runId` and `seq`). Keep the order that `append`
receives. `load` returns the rows; the SDK parses them and skips a row that is not a valid event.

What the agent relies on:
- `load` runs once per thread per agent, before its first turn or `history()` call. The agent keeps
  the parsed rows in memory for its lifetime, so a store that another process writes needs a new
  agent handle to see new rows.
- `append` is the only write. One call holds one commit, and its rows carry contiguous `seq`
  values. Make that call durable before it resolves, in one write where the backend allows it. A
  batch lost here is a model step the next turn repeats.
- Never renumber or reorder `seq`. The thread continues from its highest row, and a durable runtime
  rejects a row that breaks the sequence.
- A row is opaque JSON. Store the object you receive, with every field, and return it unchanged.

Check a new store by round-tripping one turn:

```ts
const store = customStore()
await createAgent({ model, store, threadId: 'c1' }).send('hello')
console.log((await store.load('c1')).length)
```

The count is at least one, and a second agent over the same store and thread answers
`lastText()` without a new prompt.

## Move a thread from a store to a runtime

There is no supported import path. A store holds the thread log and nothing else: no inbox, no
lifecycle mark, no sequence guard, so its rows cannot become a runtime's thread by copying them.
Start the thread again with a `runtime`, or write a one-off importer against the runtime's own
tables and seed the thread row's `last_seq` to match the rows you inserted. Test the imported
thread with one `resume()` before you delete the original store. Do not pass `store` and `runtime`
together; `createAgent` rejects that.

---

Example: [`examples/file-store.ts`](../examples/file-store.ts)
