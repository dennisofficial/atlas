# @dltech/atlas-tools

The workspace tools every agent runs: read, write, edit, multi-edit, glob, grep and bash. Atlas
Cloud and the SDK compose these classes over the ports that the host supplies.

## Owns

- The seven tool classes and their model-facing prose.
- Path resolution, symlink checks and the write guard.
- Batch writes, atomic writes and the digests that decide staleness.
- Grep fallbacks and page limits, and the bash foreground and background runners.
- The session path environment the tools read and the shell sees.

## Does not own

- The tool base class, effects and path claims: `@dltech/atlas-core`.
- The loop that dispatches a tool: `@dltech/atlas-agent`.
- Filesystem and process implementations. A host supplies `AgentFileSystemPort` to the file and
  search tools, `ProcessPort` to grep and bash, and `FileSystemPort` and `ShellLauncher` to bash.
  The SDK ships local, unprivileged and Vercel Sandbox implementations.

## Entry points

| Import                       | Use it for                                                |
| ---------------------------- | --------------------------------------------------------- |
| `@dltech/atlas-tools`        | Every tool class, helper and prose function.              |
| `@dltech/atlas-tools/*`      | One tool or helper by file name.                          |
| `@dltech/atlas-tools/bash`   | `BashTool` and its input schema.                          |
| `@dltech/atlas-tools/inputs` | The input schemas of the file and search tools, no tools. |
| `@dltech/atlas-tools/paths`  | The session path environment shared with the shell.       |

## Capabilities

### Change a file

- `ReadTool`: read text, an image or a PDF. A text read can take a line range, and fetches only those lines.
- `WriteTool`: create or replace a file through the write guard.
- `EditTool`, `MultiEditTool`: replace one exact string, or a batch of them.
- `SerializedWrites`, `FileWriteGuardPort`: serialize the writes of one path. `withPathLock({ path, run })` is the lock below them, and it covers one process.
- `writeFileAtomically({ path, content, files })`: write a temporary file and rename it over the path. It follows a symbolic link to its target.
- `toLf(content)`, `renderUnifiedDiff(args)`: normalise line endings and render a unified diff.
- `probeFileContent({ path, files, threadId })`: a file's stats, link target and content, with a failed read kept as data.

### Search

- `GlobTool`: list files by glob, newest first.
- `GrepTool`: search contents, with a fallback when ripgrep is missing.

### Run a command

- `BashTool`: run one command in the foreground, in the background or with stdin. A foreground command moves to the background after 60 s, and a sandbox that does not report back hands the turn back with `lostContact`; with `foregroundOnly` it is killed at `timeoutMs` instead.
- `ShellLauncher`, `ShellLaunchArgs`, `ShellLaunchOutcome`: the seam a host implements to start a background shell.
- `BashOutput`: the foreground, still-running and background shapes of a result.
- `bashDescription({ backgroundAfterMs })` and the refusals (`noOpRefusal`, `watchRefusal`, `idlingRefusal`): the model-facing prose.

### Resolve a session path

- `sessionPathsOf({ threadId, home? })`: the session, thread, context and images directories. A caller adds `routineDir` for the run of a routine.
- `sessionEnvironmentOf(paths)`, `pathEnvironmentOf(paths)`, `shellEnvironmentOf({ paths, base })`: the variables the tools read and the shell sees.
- `PathEnvironment`: the environment a tool resolves a path against. `pathEnvironmentNote`: the prompt fragment that tells the model how to use it.

## Usage

```ts
import { BashTool } from '@dltech/atlas-tools/bash'
import { ReadTool } from '@dltech/atlas-tools/read'

const read = new ReadTool({ files: agentFiles, pathEnv })
const bash = new BashTool({ launcher, files, processes, shellEnv })
```

## Rules

- A tool calls only its ports. Never import `node:fs` or `node:child_process` in a tool.
- A tool outcome for the model is its `modelText`. A refusal is an `ok: false` outcome, not a throw.
- Keep the tool names the model sees unchanged: `read`, `write`, `edit`, `multi_edit`, `glob`,
  `grep`, `bash`.

## See also

- `apps/api/src/agent/runtime/tools.ts`: the Atlas Cloud composition.
- `packages/sdk/src/prebuilt`: the SDK's AI SDK wrappers over these classes.
