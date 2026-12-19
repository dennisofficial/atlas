# @dltech/atlas-tools

The workspace tools every agent runs: read, write, edit, multi-edit, glob, grep and bash. Atlas
Cloud and the SDK use these classes over `FileSystemPort`, `ProcessPort` and `ShellLauncher`.

## Owns

- The seven tool classes and their model-facing prose.
- Path resolution, symlink checks and the write guard.
- Batch writes, atomic writes and the digests that decide staleness.
- Grep fallbacks and page limits, and the bash foreground and background runners.
- The session path environment the tools read and the shell sees.

## Does not own

- The tool base class, effects and path claims: `@dltech/atlas-core`.
- The loop that dispatches a tool: `@dltech/atlas-agent`.
- Filesystem and process implementations: a host supplies `FileSystemPort`, `ProcessPort` and
  `ShellLauncher`. The SDK ships local, unprivileged and Vercel Sandbox implementations.

## Entry points

| Import                      | Use it for                                          |
| --------------------------- | --------------------------------------------------- |
| `@dltech/atlas-tools`       | Every tool class, helper and prose function.        |
| `@dltech/atlas-tools/*`     | One tool or helper by file name.                    |
| `@dltech/atlas-tools/bash`  | Only the bash tool and its prose.                   |
| `@dltech/atlas-tools/paths` | The session path environment shared with the shell. |

## Capabilities

### Change a file

- `ReadTool`, `ReadFileTool`, `ReadImageTool`: read text, a range, a whole file or an image.
- `WriteTool`: create or replace a file through the write guard.
- `EditTool`, `MultiEditTool`: replace one exact string, or a batch of them.
- `AtomicWrite`, `SerializedWrites`: write a file atomically and serialize writes per path.

### Search

- `GlobTool`: list files by glob, newest first.
- `GrepTool`: search contents, with a fallback when ripgrep is missing.
- `PathLock`: keep a read and a write from interleaving dangerously.

### Run a command

- `BashTool`: run one command in the foreground, in the background or with stdin.
- `ShellLauncher`: the seam a host implements to start a background shell.
- `bashDescription`, `bashProse`: the model-facing description and refusals.

## Usage

```ts
import { BashTool, ReadTool } from '@dltech/atlas-tools'
import { LocalFileSystemPort } from './local-files'
import { LocalProcessPort } from './local-process'

const files = new LocalFileSystemPort()
const processes = new LocalProcessPort()
const read = new ReadTool(files, undefined)
const bash = new BashTool({ launcher, files, processes })
```

## Rules

- A tool calls only its ports. Never import `node:fs` or `node:child_process` in a tool.
- A tool outcome for the model is its `modelText`. A refusal is an `ok: false` outcome, not a throw.
- Keep the tool names the model sees unchanged: `read`, `write`, `edit`, `multi_edit`, `glob`,
  `grep`, `bash`.

## See also

- `apps/api/src/agent/runtime/tools.ts`: the Atlas Cloud composition.
- `packages/sdk/src/prebuilt`: the SDK's AI SDK wrappers over these classes.
