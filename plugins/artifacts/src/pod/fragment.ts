import { PromptFragment } from '@dltech/atlas-core'

const OVERVIEW = [
  'An artifact is a small public app at a fixed URL. Its files live in one folder per artifact',
  'under the artifacts root, never inside this session\u2019s repository, and the artifact name is the',
  'folder name and the link. Start with `artifact_create`, edit the files it made, then run',
  '`artifact_push` with the same name. Run `artifact_pull` to continue an artifact from another',
  'session, and `artifact_list` to see every artifact and its URL.',
].join('\n')

const STATIC_WAY = [
  'Static (the default): plain files, no `artifact.json`. The folder is served as it is.',
  'Every HTML page gets `window.atlas.storage`, a JSON store that every visitor shares:',
  '```js',
  "const visits = (await window.atlas.storage.get('visits')) ?? 0",
  "await window.atlas.storage.set('visits', visits + 1)",
  "await window.atlas.storage.delete('draft')",
  "const entries = await window.atlas.storage.list('todo:')",
  '```',
  '`get` resolves the value or `null`; `list` resolves `[{ key, size, updatedAt }]`.',
  '`artifact_data` reads, seeds or fixes the same store from the session.',
].join('\n')

const BUILD_WAY = [
  'Build: for a bundler such as Vite. The build runs in the pod on push and `outDir` is served.',
  '```json',
  '{ "build": { "install": "bun install", "cmd": "bun run build", "outDir": "dist" } }',
  '```',
].join('\n')

const WORKER_WAY = [
  'Worker: for server code. Files under `_worker/` run as a Cloudflare Worker and are never served.',
  '```json',
  '{ "runtime": "worker", "worker": { "main": "_worker/main.js" } }',
  '```',
  '```js',
  'export default {',
  '  async fetch(request, env) {',
  "    if (new URL(request.url).pathname === '/api/hits') {",
  "      const hits = ((await env.STORAGE.get('hits')) ?? 0) + 1",
  "      await env.STORAGE.set('hits', hits)",
  '      return Response.json({ hits })',
  '    }',
  '    return env.ASSETS.fetch(request)',
  '  },',
  '}',
  '```',
  '`env.STORAGE` is the same store as `window.atlas.storage`, `env.ASSETS` serves the static',
  'files, and `env.ARTIFACT` is the artifact\u2019s subdomain. With a `build` block, `_worker/` sits',
  'inside `outDir`.',
].join('\n')

export class ArtifactsFragment extends PromptFragment {
  readonly id = 'artifacts.tools'

  text(): string {
    return [OVERVIEW, STATIC_WAY, BUILD_WAY, WORKER_WAY].join('\n\n')
  }
}
