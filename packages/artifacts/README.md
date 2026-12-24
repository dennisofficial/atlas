# @dltech/atlas-artifacts

The artifact format. An artifact is a small app that an agent publishes to a fixed
`<subdomain>.byatlas.site` URL. This package holds the spec, the manifest, the storage keys, the
route resolution and the file selection. The API and the serving worker agree through it.

## Owns

- The `artifact.json` spec (`build`, `serve`, `publish`, `ai`) and its hash.
- The wire shapes, path, header and error codes for the artifact worker's AI env API.
- The version manifest: entries, size limits and manifest hash.
- The object-storage keys for the source tree, the route tree and the live route pointer.
- The route candidates for one request, including the SPA and not-found fallbacks.
- The data-store keys under `artifacts/<subdomain>/_data/`.
- The rule that decides which files of a project folder an artifact publishes.
- The subdomain format and its derivation from bytes or a label.

## Does not own

- The object read and write. The API and the serving worker own their storage adapters.
- The build of an artifact, and the `artifact_*` tools. `@dltech/atlas-plugin-artifacts` owns both.
- The HTTP serve of a request. `apps/artifacts-host` owns that.
- The database rows. `apps/api` owns them.

## Entry points

| Import                         | Use it for                                                                |
| ------------------------------ | ------------------------------------------------------------------------- |
| `@dltech/atlas-artifacts`      | The pure format: spec, manifest, limits, keys, routes, subdomains.        |
| `@dltech/atlas-artifacts/node` | Filesystem work in a Bun process: walk a tree, hash a file, select files. |

## Capabilities

### Parse and hash the spec

- `parseSpec(raw)`: returns an `ArtifactSpec` or throws `ArtifactSpecError`.
- `specHash(spec)`: returns the canonical hash of a spec.
- `sha256Hex(bytes)` takes a `Uint8Array`. Use it for raw bytes, not a spec object.
- `artifactSpecSchema` validates `artifact.json` (`SPEC_FILE_NAME`). The default runtime is `static`. For `worker`, put `worker.main` under `_worker/` (`WORKER_DIRECTORY`).
- A `build` needs `cmd` and a relative `outDir` below the artifact root. It uses `node22` and can run `install` first. `timeoutSec` defaults to 300 and accepts 10 through 900.
- `serve.spa` defaults to `false`. An optional `serve.notFound` names a relative path. Both `publish.include` and `publish.exclude` default to empty lists.
- `ai.env` maps env var names to `<provider>` or `<provider>:<kind>`. `ai` requires `runtime: "worker"`. Names match `^[A-Z_][A-Z0-9_]*$` and must not clash with the host bindings `STORAGE`, `ASSETS`, `REALTIME` or `ARTIFACT`. A name must not be another declared name's `<NAME>_ACCOUNT_ID` companion, because the host would overwrite it. The provider is a reachable `EAuthProvider` and the kind is an `EAuthKind` the provider allows. `parseSpec` refuses an unknown provider or a kind the provider does not offer.

### Declare and read artifact AI env

- `ARTIFACT_AI_CREDENTIAL_PATH`, `ARTIFACT_AI_CREDENTIAL_HEADER`, `artifactAiEnvSchema`, `artifactAiEnvRequestSchema` (`ArtifactAiEnvRequest`) and `artifactAiCredentialErrorSchema` are the wire contract between `apps/artifacts-host` and the API.
- `EArtifactAiError` holds the stable codes: `ai-credential-not-declared`, `ai-credential-invalid`, `ai-credential-unauthorized`, `ai-artifact-not-found` and `ai-credential-unavailable`. `ArtifactAiError` carries one code and a message.
- `aiEnvOf(spec)` returns the declared name-to-credential map, and `credentialNameOf(value)` parses one value. `artifactAiAccountIdName(name)` builds the `<NAME>_ACCOUNT_ID` companion key. An answer is an `ArtifactAiEnv`: the resolved `values` and an optional `expiresAt`.
- `artifactWorkerEnvHash` and `artifactWorkerIdOf` build the Dynamic Worker id from the resolved values, so a changed credential loads a fresh isolate.

### Check a version

- `parseManifest(raw)` returns `ManifestEntry` records or throws `ArtifactManifestError`. Use `ManifestTree` to distinguish source files (`'src'`) from output files (`'dist'`) at the same path.
- `safeParseManifest(raw)`: returns `{ ok: true, entries }` or `{ ok: false }`.
- `manifestHash(entries)`: the hash of a version.
- `entriesByPath(entries, tree)`: the `Map` of the path to the entry in one `ManifestTree`.
- `exceededBy(entries)`: returns `{ reason }`, or `null` when the version fits.
- `MAX_FILES_PER_VERSION`, `MAX_BYTES_PER_VERSION`, `MAX_BYTES_PER_USER`: the version and user
  limits.
- `MAX_DATA_KEY_CHARS`, `MAX_DATA_VALUE_BYTES`: the data-store limits, 200 characters and 1 MiB.
- `MAX_ROOM_NAME_CHARS`, `MAX_ROOM_MESSAGE_BYTES`, `MAX_ROOM_SOCKETS`: the real-time room limits,
  200 characters, 64 KiB and 64 sockets.

### Build storage keys

- `routePrefixOf`, `sourcePrefixOf`, `routeVersionPrefixOf`, `sourceVersionPrefixOf`: the tree and
  version prefixes.
- `routeFilePathOf`, `sourceFilePathOf`, `routePathOf`: the object key of a file and of the live
  pointer.
- `routeVersionOfKey`, `sourceVersionOfKey`: the version inside a key, or `null`.
- `previewPrefixOf({ id })`: the prefix of the preview tree. `previewPathOf({ id, version })`: the
  object key of the preview image of one version, `artifacts/<id>/_preview/v<version>/preview.jpg`.
  `previewVersionOfKey({ id, key })`: the version inside a preview key, or `null`.
- `dataPrefixOf({ id })`: the prefix of the data store. `dataPathOf({ id, key })`: the object key of
  one entry. `dataKeyOfPath({ id, path })`: the entry key of an object path, or `null`.

### Resolve a request

- `sanitizeRequestPath(pathname)`: the safe path. It returns `null` when the function refuses the
  path.
- `routeCandidatesOf(args)` returns a `RouteResolution` or `null` for an unsafe path. Try each `RouteCandidate` in order. The fallback `notFound` can be `null`.
- `contentTypeOf(path)`, `UNKNOWN_CONTENT_TYPE`: the response type of a file.

### Select the files to publish

- `selectionPolicyOf(spec)`: the policy of a spec, with `hardExcluded`, `forceIncluded` and
  `forceExcluded`.
- `selectedByPolicy(args)`: true when the policy keeps a path.
- `isHardExcluded(args)`: true for `.git`, `node_modules`, `.venv`, `__pycache__`, a `.env*`
  file and a path escape. `.env.example` is the one exception.
- `HARD_EXCLUDED`: the excluded names.

### Name an artifact

- `isSubdomain`, `assertSubdomain`: the check and the checked value.
- `subdomainOfBytes(bytes)`, `subdomainOfLabel(label)`: a subdomain from random bytes, or the
  normalized label, or `null` when the label is not a subdomain.
- `subdomainSchema`, `Subdomain`, `SUBDOMAIN_PATTERN`, `SUBDOMAIN_LENGTH`: the format and the
  checked type.

### Type a worker module

- `workerModuleTypeOf(path)` selects the `WorkerModuleType` for a Dynamic Worker. Both `.js` and `.mjs` give `js`. Files with `.cjs`, `.json` or `.wasm` keep their module type. Other files default to `text`.

### Link a project folder to an artifact

- `linkedSubdomainOf(raw)`: the `subdomain` field of a parsed `artifact.json`, or `null` when the
  file has no such field. It throws `ArtifactSpecError` when the field is not a subdomain.
- `linkedSpecText(args)`: the spec text with the `subdomain` field set.

### Walk a project folder (node entry point)

- `selectFiles({ dir })`: the sorted relative paths under `dir` that the `publish` policy of
  `artifact.json` keeps. In a git repository it takes the tracked and the unignored files from git.
  Otherwise it reads the ignore files. `artifact_push` does not call it.
- `walkTree({ root, filter })`: an async iterator of `WalkedFile`.
- `hashFile(path)`: the SHA-256 hash of a file.
- `randomToken(bytes)`: an 8-character base-36 token.

## Usage

```ts
import { contentTypeOf, routeCandidatesOf } from '@dltech/atlas-artifacts'

const resolution = routeCandidatesOf({ id, version, pathname: url.pathname, serve: spec.serve })
const first = resolution?.candidates[0]
const type = first === undefined ? undefined : contentTypeOf(first.path)
```

## Rules

- Import `@dltech/atlas-artifacts` in a pure context. It has no filesystem, network or clock.
- Import `@dltech/atlas-artifacts/node` only in a Bun process that can read the filesystem and run
  `git`.
- Use `sanitizeRequestPath` before you build a key from a request path.

## See also

- `docs/artifacts.md` for the pieces and the publish flow.
- `apps/api/src/api/cloud/artifacts` for the API that calls this package.
