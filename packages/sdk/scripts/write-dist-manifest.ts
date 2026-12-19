import { readFile, writeFile } from 'node:fs/promises'
import { copyFileSync, existsSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { packDocs } from './pack-docs'
import { generateReference } from './reference'

const here = dirname(fileURLToPath(import.meta.url))
const packagePath = join(here, '..', 'package.json')
const distDir = join(here, '..', 'dist')
const readmePath = join(here, '..', 'npm-readme.md')

const source: {
  name: string
  version: string
  dependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
  peerDependenciesMeta?: Record<string, { optional?: boolean }>
} = JSON.parse(await readFile(packagePath, 'utf8'))

const dependencies = Object.fromEntries(
  Object.entries(source.dependencies ?? {}).filter(([name]) => !name.startsWith('@dltech/')),
)

const peerDependencies = Object.fromEntries(
  Object.entries(source.peerDependencies ?? {}).filter(([name]) => !name.startsWith('@dltech/')),
)

await packDocs({
  docs: join(here, '..', 'docs'),
  examples: join(here, '..', 'examples'),
  dist: distDir,
  reference: generateReference,
})

const jsFiles = readdirSync(distDir)
  .filter((file) => file.endsWith('.js'))
  .sort()
const hasTypes = existsSync(join(distDir, 'index.d.ts'))
const hasTools = existsSync(join(distDir, 'tools.js'))
const hasToolsTypes = existsSync(join(distDir, 'tools.d.ts'))
const hasSandbox = existsSync(join(distDir, 'sandbox.js'))
const hasSandboxTypes = existsSync(join(distDir, 'sandbox.d.ts'))
const hasSandboxVercel = existsSync(join(distDir, 'sandbox-vercel.js'))
const hasSandboxVercelTypes = existsSync(join(distDir, 'sandbox-vercel.d.ts'))
const hasSandboxEve = existsSync(join(distDir, 'sandbox-eve.js'))
const hasSandboxEveTypes = existsSync(join(distDir, 'sandbox-eve.d.ts'))

const manifest = {
  name: '@byatlas/agent-sdk',
  version: process.env.SDK_VERSION ?? source.version,
  description: 'Run the Atlas agent loop in-process with the Vercel AI SDK.',
  keywords: ['agent', 'ai-sdk', 'llm', 'tools'],
  license: 'MIT',
  homepage: 'https://docs.byatlas.io/sdk',
  bugs: { url: 'https://github.com/dennisofficial/atlas/issues' },
  type: 'module',
  main: './index.js',
  module: './index.js',
  files: [
    ...jsFiles,
    'index.d.ts',
    ...(hasToolsTypes ? ['tools.d.ts'] : []),
    ...(hasSandboxTypes ? ['sandbox.d.ts'] : []),
    ...(hasSandboxVercelTypes ? ['sandbox-vercel.d.ts'] : []),
    ...(hasSandboxEveTypes ? ['sandbox-eve.d.ts'] : []),
    'README.md',
    'AGENTS.md',
    'docs',
    'examples',
    'LICENSE',
  ],
  repository: {
    type: 'git',
    url: 'git+https://github.com/dennisofficial/atlas.git',
    directory: 'packages/sdk',
  },
  ...(hasTypes ? { types: './index.d.ts' } : {}),
  exports: {
    '.': {
      ...(hasTypes ? { types: './index.d.ts' } : {}),
      import: './index.js',
    },
    ...(hasTools
      ? {
          './tools': {
            ...(hasToolsTypes ? { types: './tools.d.ts' } : {}),
            import: './tools.js',
          },
        }
      : {}),
    ...(hasSandbox
      ? {
          './sandbox': {
            ...(hasSandboxTypes ? { types: './sandbox.d.ts' } : {}),
            import: './sandbox.js',
          },
        }
      : {}),
    ...(hasSandboxVercel
      ? {
          './sandbox/vercel': {
            ...(hasSandboxVercelTypes ? { types: './sandbox-vercel.d.ts' } : {}),
            import: './sandbox-vercel.js',
          },
        }
      : {}),
    ...(hasSandboxEve
      ? {
          './sandbox/eve': {
            ...(hasSandboxEveTypes ? { types: './sandbox-eve.d.ts' } : {}),
            import: './sandbox-eve.js',
          },
        }
      : {}),
  },
  engines: { node: '>=20' },
  dependencies,
  ...(Object.keys(peerDependencies).length === 0 ? {} : { peerDependencies }),
  ...(source.peerDependenciesMeta === undefined
    ? {}
    : { peerDependenciesMeta: source.peerDependenciesMeta }),
}

await writeFile(join(distDir, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
const readme = await readFile(readmePath, 'utf8')
const gettingStarted = await readFile(join(distDir, 'docs/getting-started.md'), 'utf8')
const guide = gettingStarted
  .replace(/^# /, '## ')
  .replaceAll(/^## (?!Getting started$)/gm, '### ')
  .replaceAll(/\]\(\.\/([\w-]+)\.md(?=[)#])/g, (_, slug: string) =>
    slug === 'README' ? '](https://docs.byatlas.io/sdk' : `](https://docs.byatlas.io/sdk/${slug}`,
  )
  .replaceAll(
    '](../examples/',
    '](https://github.com/dennisofficial/atlas/blob/main/packages/sdk/examples/',
  )
await writeFile(join(distDir, 'README.md'), `${readme.trim()}\n\n${guide}`)
copyFileSync(join(here, '..', 'LICENSE'), join(distDir, 'LICENSE'))
