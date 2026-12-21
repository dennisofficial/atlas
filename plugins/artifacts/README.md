# @dltech/atlas-plugin-artifacts

The artifact tools a session uses to create, publish, restore, seed the data of and delete its artifacts. An
artifact is a small public app at a fixed URL whose files live in one folder under the artifacts
root. The API composes it as the `artifacts` plugin, so every session and sub-agent has it.

## Owns

- The tools `artifact_create`, `artifact_push`, `artifact_pull`, `artifact_list`, `artifact_data` and
  `artifact_delete`.
- The artifacts root: `/atlas/workspaces/artifacts` in a cloud session whose project sits under
  `/atlas/workspaces`, and `<atlas home>/artifacts` everywhere else. One folder per artifact, named
  by the artifact name.
- The push flow in the pod: list the source, apply the selection policy, build when `artifact.json`
  declares `build`, upload each file to its presigned URL and commit the version.

## Does not own

- The artifact record, the version, the presigned URLs and the live route. The control plane does
  that through `ctx.control.artifacts` (`PodArtifacts`).
- The served page, the injected `window.atlas.storage` and `window.atlas.realtime` SDK and the
  worker runtime. `apps/artifacts-host` owns those.
- The build limits and the selection policy. `@dltech/atlas-artifacts` owns them.

## Entry points

| Import                                   | Use it for                                                     |
| ---------------------------------------- | -------------------------------------------------------------- |
| `@dltech/atlas-plugin-artifacts/core`    | `artifactsCoreSlots`: no events, views or commands.            |
| `@dltech/atlas-plugin-artifacts/pod`     | `artifactsPod`, the six tools, the fragment and the push flow. |
| `@dltech/atlas-plugin-artifacts/control` | `artifactsControl`, an empty control slot.                     |
| `@dltech/atlas-plugin-artifacts/client`  | `artifactsClient`, an empty client slot.                       |

## Capabilities

- `ARTIFACT_TOOLS`: the six tool names.

### Publish a folder

- `pushArtifact({ ctx, folder, name, signal })`: reads `artifact.json` when it exists, lists the
  files, runs the build, uploads and commits. It answers the committed artifact, the version and the
  file counts, or the reason it pushed nothing. When the control plane returns a
  `previewUploadUrl`, the push also captures a 960×600 JPEG of the live page after the commit and
  uploads it. The capture uses the pod's Playwright and permits only same-origin HTTPS GETs. A timeout, missing browser or failed preview upload does not undo the push.
- `runBuild({ ctx, folder, build, signal })`: runs `install` and then `cmd` inside the folder until
  `timeoutSec`, keeping the last `ARTIFACT_LOG_MAX_CHARS` characters of output.
- `artifactsRootOf({ projectDirectory, homeDirectory })` and `artifactFolderOf({ root, name })`: the
  folder a name maps to.
- `artifactNameSchema`: a lowercase slug of 1 to 48 letters, digits and dashes.

## Plugin contributions

### Pod tier (`artifactsPod`)

| Kind   | Name              | What it adds                                                                                                         |
| ------ | ----------------- | -------------------------------------------------------------------------------------------------------------------- |
| Tool   | `artifact_create` | Mints the artifact, makes its folder, writes a starter `index.html` and publishes it, so the URL is live at once.    |
| Tool   | `artifact_push`   | Publishes the folder at its fixed URL, building first when `artifact.json` says how.                                 |
| Tool   | `artifact_pull`   | Replaces the folder with the live source of the artifact, so another session can continue it.                        |
| Tool   | `artifact_list`   | Lists every artifact with its URL and whether a local folder holds it.                                               |
| Tool   | `artifact_data`   | Lists, reads, writes or deletes keys in the artifact's shared JSON store, the same one `window.atlas.storage` reads. |
| Tool   | `artifact_delete` | Deletes any artifact the account owns with its source, files and data, so its URL stops serving. The folder stays.   |
| Prompt | `artifacts.tools` | Points every prompt group to `references/artifacts.md` in the `atlas` skill for static sites, builds and workers.    |

## Usage

```ts
import { definePlugin } from '@dltech/atlas-plugin-sdk'
import { artifactsClient } from '@dltech/atlas-plugin-artifacts/client'
import { artifactsControl } from '@dltech/atlas-plugin-artifacts/control'
import { artifactsCoreSlots } from '@dltech/atlas-plugin-artifacts/core'
import { artifactsPod } from '@dltech/atlas-plugin-artifacts/pod'

export const artifactsPlugin = definePlugin({
  name: 'artifacts',
  ...artifactsCoreSlots,
  pod: artifactsPod,
  control: artifactsControl,
  client: artifactsClient,
  transport: 'none',
})
```

## Rules

- The tools take a `name`, never a path. The name is the folder name and the link.
- Every pod step is a `ctx.call` and every record step is a `ctx.control` call, so a tool keeps no
  module state across a handoff.
- A push never mints a URL. An unknown name is refused, and the agent runs `artifact_create`.
- `artifact.json` is opt-in: no file means the folder is served as it is.

## See also

- `docs/artifacts.md`.
