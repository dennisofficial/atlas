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

const peerDependenciesMeta = Object.fromEntries(
  Object.entries(source.peerDependenciesMeta ?? {}).filter(
    ([name]) => !name.startsWith('@dltech/'),
  ),
)

await packDocs({
  docs: join(here, '..', 'docs'),
  examples: join(here, '..', 'examples'),
  dist: distDir,
  reference: generateReference,
})

const bundles = readdirSync(distDir)
  .filter((name) => name.endsWith('.js') || name.endsWith('.d.ts'))
  .sort()
const hasTypes = existsSync(join(distDir, 'index.d.ts'))
const hasTools = existsSync(join(distDir, 'tools.js'))
const hasToolsTypes = existsSync(join(distDir, 'tools.d.ts'))
const hasWorkflow = existsSync(join(distDir, 'workflow.js'))
const hasWorkflowTypes = existsSync(join(distDir, 'workflow.d.ts'))
const hasRemote = existsSync(join(distDir, 'remote.js'))
const hasRemoteTypes = existsSync(join(distDir, 'remote.d.ts'))
const hasFolder = existsSync(join(distDir, 'folder.js'))
const hasFolderTypes = existsSync(join(distDir, 'folder.d.ts'))
const hasChat = existsSync(join(distDir, 'chat.js'))
const hasChatTypes = existsSync(join(distDir, 'chat.d.ts'))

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
  files: [...bundles, 'README.md', 'AGENTS.md', 'docs', 'examples', 'LICENSE'],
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
    ...(hasWorkflow
      ? {
          './workflow': {
            ...(hasWorkflowTypes ? { types: './workflow.d.ts' } : {}),
            import: './workflow.js',
          },
        }
      : {}),
    ...(hasRemote
      ? {
          './remote': {
            ...(hasRemoteTypes ? { types: './remote.d.ts' } : {}),
            import: './remote.js',
          },
        }
      : {}),
    ...(hasFolder
      ? {
          './folder': {
            ...(hasFolderTypes ? { types: './folder.d.ts' } : {}),
            import: './folder.js',
          },
        }
      : {}),
    ...(hasChat
      ? {
          './chat': {
            ...(hasChatTypes ? { types: './chat.d.ts' } : {}),
            import: './chat.js',
          },
        }
      : {}),
  },
  engines: { node: '>=20' },
  dependencies,
  ...(Object.keys(peerDependencies).length === 0 ? {} : { peerDependencies }),
  ...(Object.keys(peerDependenciesMeta).length === 0 ? {} : { peerDependenciesMeta }),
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
