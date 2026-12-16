# @dltech/atlas-plugin-memory

Gives a thread named memory entries that live in Atlas Cloud, and records the memory index as pinned context that the system prompt carries. The `memory` tool writes, reads, edits and deletes an entry in the global, group or project scope.

## Owns

- The `memory` tool and its four actions: `write`, `read`, `edit` and `delete`.
- The `memory-reconcile` notice that tells the model when the index grows too large.

## Does not own

- Storage. The `PodMemory` port on `ctx.control.memory` reads and writes the entries.
- The text that describes the memory rules to the model. `memoryPromptText()` in `packages/core` gives it.
- The memory screen. Each client draws it.

## Entry points

| Import                                | Use it for                                                             |
| ------------------------------------- | ---------------------------------------------------------------------- |
| `@dltech/atlas-plugin-memory/core`    | `memoryIndexOf` and `memoryCoreSlots`.                                 |
| `@dltech/atlas-plugin-memory/pod`     | `memoryPod`: the tool, the hook, the resource and the prompt fragment. |
| `@dltech/atlas-plugin-memory/control` | `memoryControl`: an empty control slot.                                |
| `@dltech/atlas-plugin-memory/client`  | `memoryClient`: a client slot with no hook.                            |

## Capabilities

### Read the index

- `memoryIndexOf({ project, group, memories })`: the index text. It lists the global entries first, then the group entries, then the project entries, and writes `(none yet)` for an empty scope.

### Use the tool

- `MEMORY_TOOLS` (from `/pod`): the list that holds `memory`.
- `memoryIndexResource` and `MEMORY_INDEX_RESOURCE` (from `/pod`): the pod resource that holds the memory index text, and its name.

## Plugin contributions

### Pod tier (`memoryPod`)

| Kind       | Name                        | What it adds                                                                                                                         |
| ---------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Tool       | `memory`                    | `write`, `read`, `edit` and `delete` on one entry in the global, group or project scope.                                             |
| Hook       | `memory-index` (beforeTurn) | At the start of a turn, the hook pins the index as context if the resource has loaded. It emits nothing before that.                 |
| Resource   | `memory-index`              | The rendered index text for this session.                                                                                            |
| Prompt     | `memory.instructions`       | Reaches the main thread only. Tells the model when to read entries, when to trust them, which scope to save to and what not to save. |
| Child deny | `memory`                    | A sub-agent cannot call the tool.                                                                                                    |

A write can also return a system notice of kind `memory-reconcile`. The notice names the entries that need a rewrite, so the index stays small.

### Core tier (`memoryCoreSlots`)

Declares no events, no views and no commands.

### Client tier (`memoryClient`)

`memoryClient` has no hook. The transcript shows the tool call as it is.

### Control tier (`memoryControl`)

Empty. The plugin has no control hook and no control command.

## Usage

```ts
import { memoryClient } from '@dltech/atlas-plugin-memory/client'
import { memoryControl } from '@dltech/atlas-plugin-memory/control'
import { memoryCoreSlots } from '@dltech/atlas-plugin-memory/core'
import { memoryPod } from '@dltech/atlas-plugin-memory/pod'
import { definePlugin } from '@dltech/atlas-plugin-sdk'

definePlugin({
  name: 'memory',
  ...memoryCoreSlots,
  pod: memoryPod,
  control: memoryControl,
  client: memoryClient,
  transport: 'none',
})
```

## Rules

- A name is lowercase words joined by hyphens, at most 100 characters, and states one claim.
- `write` needs `scope`, `name`, `description`, `type` and `body`. `type` is `user`, `feedback`, `project` or `reference`.
- `edit` needs the `revision` that the last read reported, plus `old` and `new`. The tool refuses the edit when the entry changed since that read.
- `old` must occur exactly once in the body. The edit fails when it does not.
- The description is one line and one claim, at most 200 characters. The index shows it, so a long description crowds the prompt.
- A body is at most 20,000 characters.

## See also

- [The v2 package map](../../docs/decisions/0019-v2-package-map.md)
- [`packages/plugin-sdk/src/memory.ts`](../../packages/plugin-sdk/src/memory.ts)
