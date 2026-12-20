# Repository instructions

`instructionsPlugin` adds the repository's `AGENTS.md` files to the thread as project instructions. The model reads them as context, next to the files it works on. The plugin finds the boundary, walks to the agent's working directory and follows tools into nested directories.

Try it in a trusted project with `AGENTS.md` in the root, `apps/web/AGENTS.md` and `apps/web/src/page.ts`. Give the two instruction files distinct rules. For example, put “Use Bun” in the root and “Use the design system” in the web folder. Install the [quickstart dependencies](./getting-started.md#install), set `ANTHROPIC_API_KEY` and create `instructions.ts` at the root. With no key, run the same program on a scripted model: see [Testing](./testing.md).

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { createAgent, instructionsPlugin } from '@byatlas/agent-sdk'

import { fileTools } from '@byatlas/agent-sdk/tools'

const cwd = process.cwd()
const tools = Object.fromEntries(
  Object.entries(fileTools({ root: cwd })).filter(([name]) => name === 'read'),
)
const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  cwd,
  tools,
  plugins: [instructionsPlugin({ root: cwd })],
})
const result = await agent.send('Read apps/web/src/page.ts. Which project rules apply to it?')
console.log(result.status, result.text)
```

The plugin reads the files itself. It does not merge them into `systemPrompt`; each file becomes a `context-loaded` row in the thread, so `history()` shows exactly what the model read. The next model request carries the text.

## Which files it reads

- The file is named `AGENTS.md`.
- Before every turn it reads the `AGENTS.md` at the boundary root and in each directory from there down to the agent's `cwd`.
- Without `root`, the boundary is the nearest directory at or above `cwd` that holds a `.git` entry. The plugin only checks that the entry exists; it never reads `.git`. If no ancestor has one, the boundary is `cwd`.
- A missing file, an empty file, a symbolic link, a special file and a file larger than 100 KiB are skipped. A larger file is not loaded and no warning is raised.
- Directories with no `AGENTS.md` add nothing. On a later turn, a root block whose file disappeared or became empty is retired from the prompt.

With `cwd` at `/srv/repo/apps/web` and a Git root at `/srv/repo`, the plugin checks the root, `apps` and `apps/web`, in that order. Sibling directories are skipped on startup. The block is named after the absolute path, so the model can tell which file a rule came from.

## Follow a tool into a directory

After a tool call that succeeds, the plugin looks at the call input for a string field named `path`, `file_path` or `workdir`. It resolves the value against the agent's project directory. A path outside the boundary is ignored. For a path inside, it reads the `AGENTS.md` of each directory from the root down to the touched path, except the directories the turn already covered.

With `cwd` back at the repository root, reading `apps/web/src/page.ts` adds `apps/web/AGENTS.md` on the next request, without adding it to the first request. A tool that returns `ok: false` adds nothing. Touching the same path again adds nothing; touching it after its `AGENTS.md` changed adds the new text.

Nested rows use the `nested-instructions` slot. You don't need `codingAgentPlugin` to get them.

## Options

Pass `InstructionsPluginOptions` when the default checkout boundary or reader does not fit.

| Option  | Type             | Use it for                                                     |
| ------- | ---------------- | -------------------------------------------------------------- |
| `root`  | `string`         | Fix the boundary. Absolute, or relative to the agent's `cwd`.  |
| `files` | `WorkspaceFiles` | Read from a virtual workspace instead of the local filesystem. |

`root` also prevents the search for `.git` in parent directories. Set it when your checkout is a subdirectory of a larger repository and the parent rules must not apply. If the agent's `cwd` is outside `root`, only the root `AGENTS.md` is loaded.

`files` replaces every read the plugin makes. There is no local fallback: if the adapter cannot answer, the file is missing. The adapter receives absolute paths and must return `undefined` from `stat` for a missing path, a link or a special file. All three methods return a promise.

## Boundaries

The plugin rejects a touched path outside the boundary, but the boundary is enforced by whichever `WorkspaceFiles` implementation you pass. Local filesystem checks cannot stop a concurrent symlink swap, and a virtual adapter must apply its own root check before it answers. The plugin is not a sandbox: it reads instruction text and adds it to the model's prompt. For untrusted code, isolate the worker and its credentials.

Do not treat a loaded `AGENTS.md` as verification. It is repository content, like a comment; the agent still checks the code.

## See what the model read

```ts
for (const row of await agent.history()) {
  if (row.type !== 'context-loaded') continue
  if (row.slot === 'instructions') console.log('repo rules', row.key)
  if (row.slot === 'nested-instructions') console.log('nested rules', row.key)
}
```

Append the loop above and run `bun instructions.ts`. Expect `repo rules` for the root and `nested rules` for the web directory after the model reads the file. If the nested row is missing, check which path the model sent and whether the read succeeded.

A reopened thread does not repeat the same root files. The loop compares a new block with the current block for the same slot and path and drops an identical one; a changed `AGENTS.md` is written as a replacement, so the model sees one current version.

## See a working example

[Build a workspace adapter](./workspace-files.md) for instructions and [skills](./skills.md). The [complete example](../examples/workspace-files.ts) includes the project tree, so you don't need a local checkout.
