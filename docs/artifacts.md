# Artifacts

An artifact is a small public app that an agent deploys with one tool call: a todo app, a calculator, a demo, a prototype to share. It has a fixed URL (`https://<subdomain>.byatlas.site`) for its whole life, and its source lives with it, so any session can pull it, change it and push it again. Each artifact also has one JSON data store that every visitor shares. An artifact may serve static files only, or run a Worker for server code.

The name is the handle everywhere: it is unique per user (`Artifact_userId_name_key`), it is the folder name, and it is what every tool takes. A push never mints a URL. Only `artifact_create` mints the subdomain, and the name never changes it.

The migration `20261203T0304_artifact_name_unique` made names unique. It rewrote every existing name into the slug form and gave a repeated name a `-2`, `-3` suffix inside its owner.

## Pieces

```mermaid
flowchart LR
  subgraph Pod["Session pod"]
    Tools["artifact tools"]
    Folder[("one folder per artifact")]
  end
  Plugin["plugins/artifacts"]
  Control["PodControl.artifacts"]
  API["Atlas API<br/>artifacts tRPC router"]
  DB[("Postgres<br/>Artifact, ArtifactVersion")]
  subgraph R2["R2 bucket atlas-artifacts"]
    Src["artifacts/sub/_source/vN/"]
    Out["artifacts/sub/_route/vN/"]
    Data["artifacts/sub/_data/"]
    Ptr["routes/sub.json"]
  end
  Host["artifacts-host<br/>byatlas.site"]
  Page(["Page in a browser"])
  Clients["Web, iOS, TUI<br/>Data tab"]

  Folder --> Tools
  Tools --> Plugin
  Plugin --> Control
  Control --> API
  API --> DB
  API --> Src
  API --> Out
  API --> Ptr
  API --> Data
  Host --> Ptr
  Host --> Out
  Host --> Data
  Page --> Host
  Host --> Data
  Clients --> API
```

- **The tools** are `artifact_create`, `artifact_push`, `artifact_pull`, `artifact_list`, `artifact_data` and `artifact_delete` in `plugins/artifacts/src/pod`.
- **The port** is `PodControl.artifacts`, typed in `packages/plugin-sdk/src/artifacts.ts` and bound in the API by `ArtifactsModule` to `ArtifactsPodService`.
- **The API** is `apps/api/src/api/cloud/artifacts`: it mints the artifact, hands out presigned URLs, records versions, switches the live version and serves the data store.
- **Storage paths** are shared code in `packages/artifacts`.
- **The host** (`apps/artifacts-host`) reads `routes/<subdomain>.json`, serves the files of the version it names, answers the data API and runs a Worker when the route asks for one.

## The agent flow

The tools own the folders, so the agent never picks a path:

| Where         | Folder                               |
| ------------- | ------------------------------------ |
| cloud session | `/atlas/workspaces/artifacts/<name>` |
| any other pod | `<atlas home>/artifacts/<name>`      |
- `artifact_create` takes a new name, mints the artifact and its subdomain, makes the folder, writes a starter `index.html` and publishes it at once. The URL is live when the call returns.
- The agent edits the files in that folder and runs `artifact_push` with the same name. The name is a lowercase slug of 1 to 48 letters, digits and dashes.
- Static HTML is the default and needs no `artifact.json`. A build and a worker are opt-in.
- `artifact_pull` replaces the folder with the live source of that name, and its input is the name.
- `artifact_list` names every artifact the account owns, its URL and the local folder that holds its files.
- `artifact_data` reads or changes the JSON store: `action` is `list`, `get`, `set` or `delete`.
- `artifact_delete` deletes any artifact the account owns, whichever session or project made it. It runs the same unpublish as the Delete button: the record, the source, the served files, the data and the preview go, and the URL stops serving. The local folder stays.

A folder is the only place an artifact lives. Nothing is written into the session's repository, and use of the artifacts folder never triggers the outside-project notice.

## A push

```mermaid
sequenceDiagram
  participant T as artifact_push
  participant API as Atlas API
  participant R2 as R2 bucket
  participant H as artifacts-host
  T->>T: run install and cmd when artifact.json has build
  T->>API: beginPublish with the manifest
  API->>API: reserve version N
  API-->>T: version N and presigned upload URLs
  T->>R2: upload source and served files
  T->>API: commitPublish
  API->>R2: check every upload landed
  API->>R2: write the route at version N under the artifact lock
  API-->>T: ready and the URL
  API->>R2: prune older versions
  H->>R2: the next request reads version N
```

- Every file in the folder ships, except `.env*` other than `.env.example`, `node_modules`, `.git`, `.venv` and `__pycache__`. `publish.include` and `publish.exclude` in `artifact.json` override that selection.
- With no `build` block the source is served as it is, and each file is uploaded twice: once as source and once as a served file.
- With a `build` block the push runs `install` and then `cmd` in the folder, with the environment bash gets in the pod. It uploads the source and everything under `outDir`, and the URL serves `outDir`.
- The commit is synchronous: the URL serves the new version when the tool returns. Nothing waits on a job, so nothing polls.
- Two sessions pushing at once are serialised by a per-artifact advisory lock. A commit whose version is not newer than the live one is refused with 409, and the tool tells the agent to pull, reapply and push again.
- Pruning older folders happens after the switch and never fails a push.
- An artifact that is refused, fails its build or never commits is never served. The next successful push removes its folders.

## Static previews

The iOS Artifacts tab shows a grid of screenshots, not running pages. The grid fits three columns on an open Duo, two on a phone and one on narrow panes. A tap still opens details. Web and Mac retain their live embedded previews. The TUI keeps text rows because the terminal does not need image support to browse artifacts.

The pod gets an optional presigned upload URL separate from the file manifest. After a successful commit it opens the public page once in a fresh Chromium context, with same-origin HTTPS GETs only, and uploads a 960×600 JPEG to `artifacts/<subdomain>/_preview/v<N>/preview.jpg`. The capture does not follow redirects or load third-party assets. The snapshot reflects publish time, not later changes to the data store. Capture has a time limit and cannot fail a publish.

The host reserves `/_atlas/preview.jpg` for GET and HEAD on both static and worker artifacts. It looks up only the live version. A missing image returns a non-cacheable 404. iOS keys its image cache by the live build's update time and shows an icon if there is no image. Refresh retries a missing preview. A subsequent publish prunes older screenshots, and unpublishing removes the preview tree.

## A pull

`artifact_pull` downloads the source of the live version into the folder, replacing whatever the folder held. It never restores build output or dependencies. A cloud session writes to `/atlas/workspaces/artifacts/<name>`, and any other pod writes to `<atlas home>/artifacts/<name>`.

An artifact with no published version has nothing to pull, so the agent runs `artifact_create` with a new name.

## The data store

Every artifact has one JSON store, public to every visitor, with no visitor identity.
- **Storage**: one R2 object per key at `artifacts/<subdomain>/_data/<URL-encoded key>`. The body is `JSON.stringify(value)` as UTF-8, and the content type is `application/json`. `updatedAt` is the object's last-modified time and `size` is the body's byte length.
- **Writes**: last write wins. There is no lock and no compare-and-set, and R2 is strongly consistent.
- **Keys**: at most 200 characters, and a key is any string that is not empty.
- **Values**: any JSON, at most 1 MiB per value. A larger body is refused with 413.

`apps/artifacts-host` serves the store on the artifact's own origin under `/_atlas/storage`:

| Request                                          | Answer                                    |
| ------------------------------------------------ | ----------------------------------------- |
| `GET /_atlas/storage?prefix=`                    | `{ entries: [{ key, size, updatedAt }] }` |
| `GET /_atlas/storage?key=<key>`                  | `{ key, value, size, updatedAt }`, or 404 |
| `PUT /_atlas/storage?key=<key>` with a JSON body | the written entry                         |
| `DELETE /_atlas/storage?key=<key>`               | `{ deleted }`                             |

The key is a query parameter, never a path segment, so every key a page may use survives the
browser's dot-segment normalisation: `.`, `..`, `/`, spaces and unicode included.
- **The page SDK** is served at `/_atlas/storage.js` and injected into every HTML response, static or worker, so an artifact needs no script tag. It gives `window.atlas.storage` with `get(key)`, `set(key, value)`, `delete(key)` and `list(prefix?)`.
- **The agent** reaches the same objects with the `artifact_data` tool, which is bound to `ArtifactsPort.data` and the `artifacts.dataList`, `dataGet`, `dataSet` and `dataDelete` procedures.
- **The clients** reach them through the same procedures from a Data tab on web, iOS and TUI.
- **A worker** reads the store through `env.STORAGE`, which is the same objects under the same keys. `env.STORAGE.get/set/delete/list` answer like the page SDK: `get` resolves the value or `null`.

## Real-time rooms

Two visitors of one artifact can see each other's changes at once. A room is a named WebSocket group on the artifact's own origin, and the page holds it through `window.atlas.realtime`, injected with the storage script:

```js
const room = window.atlas.realtime.join('game-abc')
room.on('open', () => {})
room.on('message', (data) => {})
room.on('peers', (count) => {})
room.on('close', () => {})
room.send({ type: 'moved', version: 7 })
room.close()
```

- `window.atlas.realtime.join(room)` connects to `GET /_atlas/realtime?room=<name>` over the same origin. The room name is 1 to 200 characters and may contain any characters.
- `open` fires on the first connect and on every reconnect. `close` fires when a live connection drops; the client reconnects on its own with exponential backoff from 0.5 s to 10 s, and at once when the browser comes back online or the page becomes visible.
- A phone that sleeps can leave a socket open that is dead. The client pings every 20 s and drops the socket when no frame arrives within 10 s, so `close` fires and it reconnects. On `online` and on becoming visible it pings within 3 s. The host answers pings without waking the room and reports a socket as a peer only while it has been heard from in the last 60 s.
- A request whose `Origin` host is not the artifact host is refused with 403. A request with no `Origin`, such as the worker publish path, is allowed.
- `send` gives the value to every other socket in the room. It answers `false` when the socket is not open. A value over 64 KiB or one that is not JSON throws, and nothing is sent.
- `on('peers', count)` reports how many sockets are in the room. The host sends it on every join and leave.
- Messages are not queued or replayed. A client that was disconnected misses what was sent while it was away, so an app keeps its state in the data store and re-reads it on `open`.

A worker publishes to every socket in a room through `env.REALTIME`:

```js
await env.REALTIME.publish('game-abc', { type: 'moved', version: 7 })
```

It answers `{ delivered }`, the number of sockets that took the frame.

Every artifact gets one room group per name, so `<subdomain>:<room>` names its Durable Object. The host owns the `ArtifactRoom` class, bound as `ROOMS` in `wrangler.jsonc`, and it uses the WebSocket Hibernation API, so a room with no traffic costs nothing. Like the data store, rooms are public: anyone who knows the artifact URL and the room name can join.

## The worker runtime

A page that needs server code opts in with `runtime: "worker"` and a `main` module under `_worker/`.

```mermaid
sequenceDiagram
  participant B as Browser
  participant H as artifacts-host
  participant W as Dynamic Worker
  participant R2 as R2 bucket
  B->>H: GET /api/todos
  H->>H: read the route for the subdomain
  H->>R2: read the modules under the version worker folder
  H->>W: load id subdomain colon vN and fetch
  W->>R2: read or write data through the STORAGE stub
  W->>H: fetch static files through the ASSETS stub
  W-->>B: the response
```

- `/_atlas/*` stays with the host. Every other request goes to the Worker.
- The Worker id is `<subdomain>:v<version>`, so a new version is a new Worker and the old one is never reused.
- Its modules are every object under `_route/v<N>/_worker/`, read at load time. A module's type follows its extension: `.js` and `.mjs` are ES modules, `.cjs` is CommonJS, `.json` is data, `.wasm` is a Wasm module, and anything else is text.
- The Worker runs with compatibility date `2026-11-11` and the `nodejs_compat` flag.
- Its environment is `STORAGE`, `ASSETS`, `REALTIME` and `ARTIFACT`, plus the plain strings the artifact declared under `ai.env`. `STORAGE` is an RPC stub with `get`, `set`, `delete` and `list` over the data store. `ASSETS` is a fetch stub that serves the static files of the same version. `REALTIME` is an RPC stub with `publish(room, data)`. `ARTIFACT` is the subdomain.
- Outbound `fetch` is allowed.
- Files under `_worker/` are never served as static files.
- The runtime is Cloudflare Dynamic Workers through the `worker_loaders` binding in `wrangler.jsonc`. It is an open beta on Workers Paid, which the account has.

## AI credentials

An artifact worker can use the owner's own provider credential instead of a key baked into its bundle. Declare the env var names it reads, like a `.env` file:

```json
{
  "runtime": "worker",
  "worker": { "main": "_worker/index.js" },
  "ai": {
    "env": {
      "AI_GATEWAY_API_KEY": "gateway",
      "CLAUDE_TOKEN": "anthropic:oauth",
      "OPENAI_API_KEY": "openai:api-key"
    }
  }
}
```

- Each key is an env var name matching `^[A-Z_][A-Z0-9_]*$` and not one of the host bindings `STORAGE`, `ASSETS`, `REALTIME` or `ARTIFACT`.
- Each value is `<provider>` or `<provider>:<kind>`. The provider is a reachable `EAuthProvider`: `anthropic`, `openai`, `openrouter`, `inference` or `gateway`. The kind is `oauth` or `api-key`, and only where the provider offers it.
- Without a kind the credential follows the active account for that provider. With a kind it uses the active account when that account has the kind, otherwise the healthiest and freshest account of that kind.
- `ai` needs `runtime: "worker"` and nothing else changes.

The worker reads plain strings from its env, exactly as server code reads a key:

```js
const gateway = createGateway({ apiKey: env.AI_GATEWAY_API_KEY })
const model = artifactModel({
  provider: 'anthropic',
  kind: 'oauth',
  token: env.CLAUDE_TOKEN,
  model: 'claude-sonnet-4-5',
})
```

The value is the API key, or the OAuth access token. For `openai:oauth` the host also sets `<NAME>_ACCOUNT_ID` to the ChatGPT account id the Codex backend needs, when Atlas knows it. A declared name that is another declared name's `<NAME>_ACCOUNT_ID` companion is refused, because the host would overwrite it. Atlas keeps the values current: the API resolves each declared name on every request to the host (active account, kind filter, `ModelTokenService.issue`, which refreshes a plan OAuth token near expiry), and rotation happens wherever Atlas already rotates. The artifact picks up a new active account on its next refresh window.

The worker never holds the shared secret or the API origin. `apps/artifacts-host` keeps a shared secret to the API and calls `POST /v1/artifacts-host/credential` with `{ action: "env", subdomain }`. The API resolves the subdomain to its owner, reads the live version's `ai.env`, and unseals the account secrets itself. The route object (`routes/<subdomain>.json`) carries the declared env names, so an artifact without `ai.env` never calls the API. The host caches the values for at most 60 s and never past the earliest OAuth expiry minus 5 minutes, and puts a short hash of the values into the Dynamic Worker id (`<subdomain>:v<N>:<hash>`), so a changed credential loads a fresh isolate with the new env. A failed call or an unresolvable name leaves the var absent and logs; the worker still runs.

`@byatlas/agent-sdk` adds `artifactModel` so a worker does not re-implement provider shaping:

```js
import { artifactModel } from '@byatlas/agent-sdk'

const model = artifactModel({
  provider: 'anthropic',
  kind: 'oauth',
  token: env.CLAUDE_TOKEN,
  model: 'claude-sonnet-4-5',
})
```

It builds an AI SDK `LanguageModel` over a static `CredentialPort` whose discard is a no-op. For `openai:oauth`, pass `accountId: env.OPENAI_API_KEY_ACCOUNT_ID`. API keys need no helper.

Known limits, deliberate and unguarded:
- Anyone with the artifact URL can make it spend the owner's credential, the same as a key baked into the bundle.
- Traffic on a plan OAuth credential draws the owner's Claude or Codex plan windows.
- The artifact's own quota failures do not rotate anything. Atlas rotates on session quota failures, and the artifact follows within about 60 s.
- A token the provider revokes early can stay in the worker until the cache window ends (60 s at most).

## `artifact.json`

The file is optional and appears only to opt in.

**No file: one static page.**

A folder that holds an `index.html` and nothing else is served as it is. There is no `artifact.json` at this level, and the push serves the folder's files unchanged.

**A build, with a single-page fallback.**

```json
{
  "build": {
    "install": "bun install",
    "cmd": "bun run build",
    "outDir": "dist",
    "timeoutSec": 300
  },
  "serve": { "spa": true }
}
```

`build.timeoutSec` is 10 to 900 and defaults to 300. `serve.spa` serves `index.html` for a path with no file extension. `serve.notFound` names a file to answer with a 404 status.

**A worker.**

```json
{
  "runtime": "worker",
  "worker": { "main": "_worker/index.js" }
}
```

`worker.main` is a path under `_worker/`, relative to the served root: the folder itself when there is no build, or `outDir` when there is one. The same applies to every other module: `_worker/` must sit in the served root. The Worker serves anything the static files do not answer, through `env.ASSETS`.

## Versions

```mermaid
stateDiagram-v2
  [*] --> uploading: beginPublish
  uploading --> ready: commit switched the live version
  uploading --> refused: a newer version is already live
  uploading --> abandoned: the push never committed
```

`ArtifactVersion.status` is `building` while an upload is in progress. Once a version is live, older rows and their folders are deleted, so only the live version is kept. `routes/<subdomain>.json` names the live version and copies the spec's `serve`, `runtime` and `worker.main` for the host.

## Limits

| Limit                  | Value                           |
| ---------------------- | ------------------------------- |
| files per version      | 2,000                           |
| bytes per version      | 25 MiB, source plus output      |
| bytes per user, stored | 500 MiB                         |
| build log kept         | 64 KiB, the tail                |
| build timeout          | 300 s by default, 900 s at most |
| data key               | 200 characters                  |
| data value             | 1 MiB                           |
| room name              | 200 characters                  |
| room message           | 64 KiB                          |
| sockets per room       | 64                              |

A version without a build counts twice against the user ceiling, because it is stored both as source and as served files.

## Known limits

- The data store has no total quota. Only the 1 MiB limit per value applies.
- Data writes are public. Any visitor of the artifact can write or delete any key.
- A Worker bundle that fails to load answers a Cloudflare 500. Nothing checks the bundle before the loader runs.
- Data has no history. The last write wins and an earlier value is not recoverable.
- One store per artifact, with no per-visitor scope and no viewer identity.
- Rooms do not replay. A socket that joins late or reconnects misses what was sent while it was away.
- A worker publishes to its own artifact's rooms only. The room name is not scoped further than the artifact.
