# Artifacts

An artifact is a public app at a fixed URL. Its source lives outside the repository. Use the folder and URL the tool returns.

- New app: call `artifact_create` with a new lowercase name. The starter page goes live immediately. Edit the files in the returned folder and call `artifact_push` with the same name.
- Existing app: use `artifact_list` to find the name. To continue from another session, use `artifact_pull`. A pull replaces the local folder. Preserve any local edits first.
- If another session published a newer version, save your changes, pull, reapply and push again. A failed build leaves the live version unchanged.
- Stale or throwaway app: call `artifact_delete` with its name. It works on any artifact of the account, from any session or project. The URL stops serving and the source and data are gone for good.

## Static files and data

Start with `index.html`. Static files need no build or `artifact.json`. Review the files before publishing. Use `publish.include` and `publish.exclude` in `artifact.json` to adjust selection. They cannot override hard exclusions such as `.git`, `node_modules`, `.venv`, `__pycache__` and `.env*` except `.env.example`.

Every visitor can read and write the same JSON store. Never put secrets in the store or page. The host injects `window.atlas.storage` into HTML. Use `artifact_data` from a session to inspect or seed the same store.

```js
const visits = (await window.atlas.storage.get('visits')) ?? 0
await window.atlas.storage.set('visits', visits + 1)
await window.atlas.storage.delete('draft')
const entries = await window.atlas.storage.list('todo:')
```

`get` returns the value or `null`. `list` returns entries with `key`, `size` and `updatedAt`. The last write wins. The example counter is not atomic.

## Real-time with other visitors

`window.atlas.realtime` is injected with the storage script. A room is a WebSocket group on the artifact's origin, and messages go to every other socket in it. Everyone who knows the URL and the room name can join, so keep secrets out.

```js
const room = window.atlas.realtime.join('game-abc')
room.on('open', async () => {
  state = (await window.atlas.storage.get('state')) ?? state
})
room.on('message', (data) => apply(data))
room.on('peers', (count) => showPlayers(count))
room.send({ type: 'moved', version: 7 })
room.close()
```

- `send` returns `false` when the socket is not open. Messages are not queued or replayed, so an app keeps its state in storage and re-reads it on `open`.
- The client reconnects on its own with backoff, on `online` and when the page becomes visible. It pings every 20 s and reconnects when a dead socket does not answer, so a phone that slept shows as gone.
- Only the artifact's own origin may open a socket. Any other `Origin` host gets 403.
- A worker publishes to every socket with `await env.REALTIME.publish('game-abc', data)`.

## Build a bundle

For a bundler, add `artifact.json` to the folder. The push runs `install` and then `cmd` in the pod. The host serves `outDir`. A pull restores source, not dependencies or build output.

```json
{
  "build": { "install": "bun install", "cmd": "bun run build", "outDir": "dist" },
  "serve": { "spa": true }
}
```

## Run server code

Set the worker entry in `artifact.json`. Put `_worker/` in the served root. With a build, that means inside `outDir`. The host never serves these modules as static files.

```json
{ "runtime": "worker", "worker": { "main": "_worker/index.js" } }
```

The worker receives requests outside `/_atlas/`. `env.STORAGE` is the same public store. `env.REALTIME.publish(room, data)` reaches every socket in a room. `env.ARTIFACT` is the subdomain. Forward file requests to `env.ASSETS`.

```js
export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname === '/api/hits') {
      const hits = (await env.STORAGE.get('hits')) ?? 0
      return Response.json({ hits })
    }
    return env.ASSETS.fetch(request)
  },
}
```

## Call AI with the owner's credential

A worker can use the artifact owner's own provider credential instead of a key in the bundle. Declare the env var names it reads in `artifact.json`; each value is `<provider>` or `<provider>:<kind>`, with provider `anthropic`, `openai`, `openrouter`, `inference` or `gateway` and kind `oauth` or `api-key`.

```json
{
  "runtime": "worker",
  "worker": { "main": "_worker/index.js" },
  "ai": {
    "env": {
      "AI_GATEWAY_API_KEY": "gateway",
      "CLAUDE_TOKEN": "anthropic:oauth"
    }
  }
}
```

The worker reads plain strings from `env`; Atlas keeps them current from your account settings, so there is no rotation or refresh in worker code. For `openai:oauth` the host also sets `<NAME>_ACCOUNT_ID` to the ChatGPT account id.

For an AI SDK model on a plan token, import `artifactModel` from `@byatlas/agent-sdk`:

```js
import { artifactModel } from '@byatlas/agent-sdk'

const model = artifactModel({
  provider: 'anthropic',
  kind: 'oauth',
  token: env.CLAUDE_TOKEN,
  model: 'claude-sonnet-4-5',
})
```

For a plain gateway key: `createGateway({ apiKey: env.AI_GATEWAY_API_KEY })`.

Anyone with the artifact URL can spend the owner's credential, visitor traffic on a plan credential draws the owner's plan windows, and a revoked token can stay in the worker for up to a minute. Keep the artifact private in spirit: do not publish an AI-backed artifact you would not share.
