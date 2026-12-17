# Cookbook: read a virtual workspace

The repository your agent works on lives in a database, a remote service or a test fixture, not on the local disk. You still want the agent to read `AGENTS.md` and load skills from it. Both plugins accept a `WorkspaceFiles` adapter, so you can put the workspace behind an in-memory store and keep the plugins' behavior.

Build one adapter and pass it to `instructionsPlugin` and `skillsPlugin`. The agent starts at the repository root, loads the root rules, loads a skill, reads a file in a subdirectory and picks up that subdirectory's rules. You need Bun and an OpenAI-compatible chat model that supports tool calls.

## 1. Point the agent at a model

In an empty directory, install the dependencies. Create `workspace.ts` and add each TypeScript block below to that file, in order.

```sh
npm i @byatlas/agent-sdk ai@7 @ai-sdk/provider@4 @ai-sdk/openai-compatible zod@4
```

Set `MODEL_BASE_URL` to your server's base URL including `/v1`. Set `MODEL_ID` to a model that supports tools. The example defaults to a local model named `qwen3`. Set `MODEL_API_KEY` if your server requires one.

```ts
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import {
  createAgent,
  instructionsPlugin,
  skillsPlugin,
  type WorkspaceFiles,
} from '@byatlas/agent-sdk'
import { tool } from 'ai'
import { posix } from 'node:path'
import { z } from 'zod'

const provider = createOpenAICompatible({
  name: 'workspace',
  baseURL: process.env.MODEL_BASE_URL ?? 'http://127.0.0.1:8080/v1',
  ...(process.env.MODEL_API_KEY ? { apiKey: process.env.MODEL_API_KEY } : {}),
  includeUsage: true,
})

const model = provider.chatModel(process.env.MODEL_ID ?? 'qwen3')
```

`chatModel()` returns a Vercel AI SDK model object. Atlas needs nothing else from the provider.

## 2. Describe the workspace

Run this example on Linux or macOS. The SDK uses your system's path conventions. Here the virtual workspace uses absolute POSIX paths. The tree below is small on purpose, but it has the parts the plugins look for: a `.git` entry to mark the repository root, a root `AGENTS.md`, a nested `AGENTS.md`, a directory skill with a bundled reference, and a source file.

```ts
const workspaceRoot = '/workspace'

const workspaceSource: Record<string, string> = {
  '/workspace/.git/HEAD': 'ref: refs/heads/main\n',
  '/workspace/AGENTS.md': [
    '# Demo repository',
    '',
    '- Run `bun test` before you push.',
    '- Write commit messages in the imperative.',
    '- Keep every guide under 300 lines.',
  ].join('\n'),
  '/workspace/apps/web/AGENTS.md': [
    '# Web app',
    '',
    '- The web app reads the release version from `src/version.ts`.',
    '- Never hard-code the release date in a component.',
  ].join('\n'),
  '/workspace/apps/web/src/page.ts': 'export const releasePage = true\n',
  '/workspace/.agents/skills/release/SKILL.md': [
    '---',
    'name: release',
    'description: Prepare a release for the current repository.',
    'when_to_use: The operator names a version to ship.',
    '---',
    '',
    'Run the release checklist for $ARGUMENTS.',
    'Read references/checklist.md before you tag.',
  ].join('\n'),
  '/workspace/.agents/skills/release/references/checklist.md': [
    '# Release checklist',
    '',
    '1. Run the test suite.',
    '2. Update the changelog.',
    '3. Tag the release.',
  ].join('\n'),
}
```

The `.git` entry can be a directory in a real checkout. Only its presence matters. The adapter never reads it, and it does not need a valid ref.

## 3. Implement `WorkspaceFiles`

The adapter has three methods. All paths are absolute. `stat` returns a `WorkspaceEntry` with `{ kind: 'file' | 'directory', size }`, or `undefined` for a missing path, a link or a special file. `list` returns the direct child names of a directory. `readText` returns the file text. Each method returns a promise.

```ts
const insideWorkspace = (path: string): boolean =>
  path === workspaceRoot || path.startsWith(`${workspaceRoot}/`)

const directoriesOf = (paths: readonly string[]): ReadonlySet<string> => {
  const directories = new Set<string>([workspaceRoot])
  for (const path of paths) {
    let parent = posix.dirname(path)
    while (parent !== workspaceRoot && insideWorkspace(parent)) {
      directories.add(parent)
      parent = posix.dirname(parent)
    }
  }
  return directories
}

const workspaceFiles = (source: Readonly<Record<string, string>>): WorkspaceFiles => {
  const files = new Map(Object.entries(source))
  const directories = directoriesOf([...files.keys()])

  const checked = (path: string): string => {
    const target = posix.normalize(path)
    if (!insideWorkspace(target)) throw new Error(`${path} is outside ${workspaceRoot}`)
    return target
  }

  return {
    stat: async (path) => {
      const target = checked(path)
      const text = files.get(target)
      if (text !== undefined) {
        return { kind: 'file', size: Buffer.byteLength(text, 'utf8') }
      }
      return directories.has(target) ? { kind: 'directory', size: 0 } : undefined
    },
    list: async (path) => {
      const target = checked(path)
      if (!directories.has(target)) throw new Error(`no directory at ${target}`)
      const names = new Set<string>()
      for (const candidate of [...directories, ...files.keys()]) {
        if (candidate === target || posix.dirname(candidate) !== target) continue
        names.add(posix.basename(candidate))
      }
      return [...names].sort()
    },
    readText: async (path) => {
      const target = checked(path)
      const text = files.get(target)
      if (text === undefined) throw new Error(`no file at ${target}`)
      return text
    },
  }
}
```

Four details make it correct:
- `checked` normalizes the path and rejects anything outside `workspaceRoot`. The plugins also reject touched paths outside their boundary, but the adapter is the place that must enforce it.
- `stat` returns `undefined` for a missing path. It must not throw on a path the plugins are probing. The exception is a path outside the root, which is a programming error or an attack, so `checked` throws.
- `list` returns names, not paths, and only direct children. The skill catalogue calls it for the skills directory and for each skill directory.
- `readText` has no fallback to `node:fs`. If the virtual workspace has no file, the read fails, as it would on disk.

The adapter is not a sandbox. It decides what these two plugins can read. A shell tool still uses the local process, and a tool that calls your API must apply the same boundary.

## 4. Read a file through the same adapter

Give the model one small tool so it can look at the workspace. It reads through the same adapter, and its `path` input is what lets the instructions plugin follow it into a subdirectory.

```ts
const files = workspaceFiles(workspaceSource)

const read = tool({
  description: 'Read one text file from the workspace. Pass an absolute path.',
  inputSchema: z.object({ path: z.string().min(1) }),
  execute: async ({ path }) => files.readText(posix.resolve(workspaceRoot, path)),
})
```

`posix.resolve` makes a relative path absolute against the workspace root. `checked` then rejects an escape, so `read({ path: '../../etc/passwd' })` fails instead of reaching the host.

## 5. Build the agent with both plugins

Pass the same `files` object to both plugins. The instructions plugin finds `/workspace/.git` through `stat` and fixes the boundary at `/workspace`. The skills plugin uses its default directory, `.agents/skills`, under the agent's `cwd`.

```ts
const agent = createAgent({
  model,
  cwd: workspaceRoot,
  tools: { read },
  plugins: [instructionsPlugin({ files }), skillsPlugin({ files })],
  maxSteps: 6,
  timeoutMs: 30_000,
  systemPrompt: [
    'You are the release assistant for this repository.',
    'Load a skill when its description matches the request.',
    'Read a file before you describe what it does.',
    'Answer in at most two sentences.',
  ].join('\n'),
})
```

Pass `instructionsPlugin({ root: workspaceRoot, files })` instead when you do not want the plugin to probe for `.git` through the adapter. The explicit root stops the search and makes the boundary independent of the workspace contents.

## 6. Run it and read the record

```ts
const result = await agent.send(
  'Load the release skill for 3.4.0. Read /workspace/apps/web/src/page.ts. What must I check before tagging?',
)

if (result.status === 'failed') throw new Error(result.message)
if (result.status !== 'completed') throw new Error(`Turn ended: ${result.status}`)

console.log(result.status)
console.log(result.text ?? '(no text)')

for (const row of await agent.history()) {
  if (row.type === 'context-loaded') console.log('context', row.slot, row.key)
  if (row.type === 'tool-called') console.log('called', row.name, JSON.stringify(row.input))
  if (row.type === 'tool-result') {
    console.log(
      'result',
      row.name,
      row.error?.message ?? row.modelText ?? JSON.stringify(row.output),
    )
  }
}
```

Run it. A model that follows the prompt loads the release skill, reads `apps/web/src/page.ts` and answers. The context rows are the evidence that the adapter served both plugins:

```sh
export MODEL_BASE_URL=http://127.0.0.1:8080/v1
export MODEL_ID=qwen3
bun workspace.ts
```

```text
completed
Check the release version in src/version.ts and run the test suite before tagging.
context instructions /workspace/AGENTS.md
called skill {"name":"release","arguments":"3.4.0"}
result skill The release skill is installed at /workspace/.agents/skills/release. ...
called read {"path":"/workspace/apps/web/src/page.ts"}
result read export const releasePage = true
context nested-instructions /workspace/apps/web/AGENTS.md
```

The root rules arrive before the first model request. The web app rules arrive only after `read` touches that directory. If the second `context` row is missing, the tool input did not use `path`, `file_path` or `workdir`, or the touched path was outside the boundary. The tool result shows which path the model sent.

## 7. Change it

- Add a second skill at `/workspace/.agents/skills/review/SKILL.md` to `workspaceSource` and rerun the program. This adapter copies the files once at startup.
- Replace the map with a call to your service inside `stat`, `list` and `readText`. Keep the boundary check before the call, and keep `stat` non-throwing for a missing path.
- Add an `AGENTS.md` under `apps/web/src`. The next file read in that directory adds the new rules on the following request.
- Test the failure the adapter owns: `files.readText('/etc/passwd')` must reject. Do the same for `stat` and `list`, because a plugin may call any of them with a path you did not anticipate.

Do not put secrets in the virtual workspace. Every `AGENTS.md` and skill body the adapter returns can reach the model's prompt.

## See a working example

[Open the complete virtual workspace assistant](../examples/workspace-files.ts). It builds the in-memory tree, passes one adapter to both plugins, and prints every context and tool row from the thread record.

```sh
cp node_modules/@byatlas/agent-sdk/examples/workspace-files.ts .
bun workspace-files.ts
```
