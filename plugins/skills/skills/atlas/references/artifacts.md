# Artifacts

An artifact is a public app at a fixed URL. Its source lives outside the repository. Use the folder and URL the tool returns.

- New app: call `artifact_create` with a new lowercase name. The starter page goes live immediately. Edit the files in the returned folder and call `artifact_push` with the same name.
- Existing app: use `artifact_list` to find the name. To continue from another session, use `artifact_pull`. A pull replaces the local folder. Preserve any local edits first.
- If another session published a newer version, save your changes, pull, reapply and push again. A failed build leaves the live version unchanged.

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

The worker receives requests outside `/_atlas/`. `env.STORAGE` is the same public store. `env.ARTIFACT` is the subdomain. Forward file requests to `env.ASSETS`.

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
