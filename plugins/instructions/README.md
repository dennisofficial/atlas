# @dltech/atlas-plugin-instructions

Records the instruction files as pinned context: the core puts the opening version into the system prompt and appends a later change as a context message. The plugin reads the personal, project group and project instructions from Atlas Cloud, and the `AGENTS.md` chain from the repository root to the project directory. It also reads the nested `AGENTS.md` files under a directory that a tool touches, and the `AGENTS.md` chain of an additional repository of the project when a tool touches a path inside it.

## Owns

- The `instructions` resource: the repository root, the project directory, the personal text, the project group text, the project text and each `AGENTS.md` file.
- The `instructions-blocks` hook: records the personal block, the group block, the project block and each `AGENTS.md` of the chain as `context-loaded` drafts in the `instructions` slot at turn start, and an empty draft for a block that went away.
- The `instructions-touch` hook: records a nested `AGENTS.md` after a tool touches a directory below the project directory, or inside one of `ctx.additionalRepoDirectories`.
- `context-loaded` event drafts for the slots `NestedInstructions` and `instructions`.
- The host view `descentInstructionsView` (`DESCENT_VIEW`): the keys of the descent blocks the log currently shows, so a removed block is retired.

## Does not own

- The storage of the personal, group and project instructions. The caller passes `personal(ctx)`, `group(ctx)` and `project(ctx)` in `InstructionsPodOptions`; `apps/api` reads the Atlas Cloud rows.
- The skills of a repository. `plugins/skills` owns them.
- The instructions that an MCP server offers. `plugins/mcp` owns them.

## Entry points

| Import                                   | Use it for                                                                   |
| ---------------------------------------- | ---------------------------------------------------------------------------- |
| `@dltech/atlas-plugin-instructions/core` | `instructionsCoreSlots`: the two host views, with no events or commands.     |
| `@dltech/atlas-plugin-instructions/pod`  | `instructionsPodOf(options)`, the resource, the hooks and the block headers. |

## Capabilities

### Build a pod slot

- `instructionsPodOf({ personal, group, project })`: makes the pod slot. The `personal` function returns the personal instructions, or `null`. The `group` function returns the instructions of the session project's group, or `null`. The `project` function returns the Atlas Cloud instructions of the session project, or `null`. A function that throws counts as `null`, and the plugin logs it.
- `instructionsResource(options)`: the resource itself, for a caller that composes the pod differently.
- `INSTRUCTIONS_RESOURCE`: the resource name, `instructions`. The resource reads the file named `AGENTS.md`.

### Write a block

- `PERSONAL_HEADER`, `GROUP_HEADER`, `PROJECT_HEADER` and `projectHeader(path)`: the header lines above a personal block, a group block, an Atlas Cloud project block and an `AGENTS.md` block. `projectHeader(path)` takes the path of the `AGENTS.md` file.

## Plugin contributions

### Pod tier (`instructionsPodOf`)

| Kind     | Name                               | What it adds                                                                                                   |
| -------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Resource | `instructions`                     | Reads the personal, group and project text, the repository root and each `AGENTS.md` file.                     |
| Hook     | `instructions-blocks` (beforeTurn) | Records the personal, group and project blocks and the root-to-project `AGENTS.md` chain.                      |
| Hook     | `instructions-touch` (afterTool)   | Records a nested `AGENTS.md` after a touched directory, and one in an additional repository on a touched path. |

The resource declares the cloud setting `PersonalInstructions`. It watches the project directory for files named `AGENTS.md`.

### Core tier (`instructionsCoreSlots`)

Declares no events, no views and no commands. It declares two host views, `instructions.nested`
(`nestedInstructionsView`) and `instructions.descent` (`descentInstructionsView`). The nested view
holds the digest of the recorded content of each nested `AGENTS.md`, so the `instructions-touch`
hook reads it with `ctx.view` and not from the log.

A caller that builds the nested blocks itself uses `nestedDigestOf(content)` and
`nestedRecordsContent({ state, key, content })` from `/core`. The second one says if a
`NestedInstructionsState` already records that content for the path `key`.

## Usage

```ts
import { instructionsPodOf } from '@dltech/atlas-plugin-instructions/pod'

const instructionsPod = instructionsPodOf({
  personal: async (ctx) => await instructions.personal(ctx.sessionId),
  group: async (ctx) => await instructions.group(ctx.sessionId),
  project: async (ctx) => await instructions.project(ctx.sessionId),
})
```

## Rules

- The prompt order is personal, then group, then project, then `AGENTS.md` from the root down. A repository file wins where the two disagree, because the model reads it later.
- The root is the nearest directory at or above the project directory that holds `.git`. The chain stops at that root.
- The resource skips a file larger than 100 KiB. It reads every candidate file and keeps at most 64 accepted files.
- The reader skips `node_modules` and `.git`.
- The nested files come from the paths that a tool names, before the next step. They do not come from a search of the whole repository at each step.
- Import `@dltech/atlas-plugin-instructions/pod` in the pod only. It reads the filesystem through the pod port.

## See also

- [The v2 package map](../../docs/decisions/0019-v2-package-map.md)
- [`packages/plugin-sdk/src/slots.ts`](../../packages/plugin-sdk/src/slots.ts)
