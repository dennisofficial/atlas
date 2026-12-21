import { cpSync, mkdirSync, mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { $ } from 'bun'

import { buildRegistry } from './build-registry'

const here = import.meta.dir
const fixtures = join(here, 'fixtures')
const repo = join(here, '../../..')
const sdkDist = join(repo, 'packages/sdk/dist')
const redirect = join(here, 'registry-smoke/redirect.cjs')

const VARIANTS = [
  { name: 'base-nova', style: 'base-nova' },
  { name: 'radix-nova', style: 'radix-nova' },
  { name: 'base-nova-aliases', style: 'base-nova' },
] as const
type Variant = (typeof VARIANTS)[number]

const fixtureFile = async (path: string): Promise<Response> => {
  const file = Bun.file(path)
  if (!(await file.exists())) return new Response(`not found: ${path}`, { status: 404 })
  return new Response(file, { headers: { 'content-type': 'application/json' } })
}

const requests: string[] = []

const serve = (registryDir: string): ReturnType<typeof Bun.serve> =>
  Bun.serve({
    port: 0,
    async fetch(request) {
      const path = new URL(request.url).pathname
      requests.push(path)
      const stock = /^\/r\/styles\/([a-z-]+)\/([a-z-]+)\.json$/.exec(path)
      if (stock !== null)
        return fixtureFile(join(fixtures, 'registry', stock[1] ?? '', `${stock[2]}.json`))
      const color = /^\/r\/colors\/([a-z]+)\.json$/.exec(path)
      if (color !== null)
        return fixtureFile(join(fixtures, 'registry', 'colors', `${color[1]}.json`))
      if (path === '/r/index.json') return fixtureFile(join(fixtures, 'registry', 'index.json'))
      const item = /^\/r\/([a-z-]+)\.json$/.exec(path)
      if (item !== null) return fixtureFile(join(registryDir, `${item[1]}.json`))
      return new Response(`unexpected request: ${path}`, { status: 404 })
    },
  })

const work = mkdtempSync(join(tmpdir(), 'atlas-registry-smoke-'))
mkdirSync(join(work, 'registry'), { recursive: true })

const pack = await $`bun pm pack --destination ${work} --ignore-scripts --quiet`.cwd(sdkDist).text()
const tarball = readdirSync(work).find((name) => name.endsWith('.tgz'))
if (tarball === undefined) throw new Error(`bun pm pack wrote no tarball:\n${pack}`)

const install = async (variant: Variant): Promise<void> => {
  const registryDir = join(work, 'registry', variant.name)
  const server = serve(registryDir)
  const base = `http://127.0.0.1:${server.port}`
  try {
    const built = await buildRegistry({
      outDir: registryDir,
      baseUrl: base,
      stockBaseUrl: `${base}/r/styles/${variant.style}`,
    })
    const app = join(work, 'apps', variant.name)
    cpSync(join(fixtures, 'apps', variant.name), app, { recursive: true })

    const started = performance.now()
    await $`bun install`.cwd(app).quiet()
    await $`bun add ${join(work, tarball ?? '')}`.cwd(app).quiet()

    const config = await Bun.file(join(app, 'components.json')).json()
    config.registries = { '@atlas': `${base}/r/{name}.json` }
    await Bun.write(join(app, 'components.json'), `${JSON.stringify(config, null, 2)}\n`)

    const urls = built.items.map((item) => `${base}/r/${item.name}.json`)
    const log = join(work, `${variant.name}-fetch.log`)
    const added = await $`node node_modules/shadcn/dist/index.js add ${urls} -y`
      .cwd(app)
      .env({
        ...process.env,
        NODE_OPTIONS: `--require ${redirect}`,
        ATLAS_REGISTRY_BASE: base,
        ATLAS_SMOKE_FETCH_LOG: log,
      })
      .nothrow()
    if (added.exitCode !== 0) throw new Error(added.stderr.toString() || added.stdout.toString())

    await $`bun add ${join(work, tarball ?? '')}`.cwd(app).quiet()

    await $`bun run typecheck`.cwd(app)
    await $`bun run build`.cwd(app).env({ ...process.env, NODE_ENV: 'production' })
    console.log(
      `${variant.name}: ${built.items.length} items in ${Math.round(performance.now() - started)}ms`,
    )
  } finally {
    server.stop()
  }
}

for (const variant of VARIANTS) await install(variant)

const outside = requests.filter((path) => !path.startsWith('/r/'))
if (outside.length > 0)
  throw new Error(`Requests outside the fixture server: ${outside.join(', ')}`)
console.log(`Served ${requests.length} requests, all from localhost. Work dir: ${work}`)
