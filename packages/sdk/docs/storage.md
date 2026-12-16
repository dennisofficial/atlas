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
directory with the same `threadId` resumes the thread.

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { createAgent, fileStore } from '@byatlas/agent-sdk'

const store = fileStore('./threads')

const first = createAgent({ model: anthropic('claude-opus-4-5'), store, threadId: 'demo' })
await first.send('Remember that my name is Ada.')

const resumed = createAgent({ model: anthropic('claude-opus-4-5'), store, threadId: 'demo' })
console.log(await resumed.lastText())
```

A row that does not parse as a core event is skipped. A malformed line does not stop the load.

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

The SDK calls `append` with batches of stamped events during a turn. Keep the order that `append`
receives. `load` returns the rows; the SDK parses them and skips a row that is not a valid event.

---

Example: [`examples/file-store.ts`](../examples/file-store.ts)
