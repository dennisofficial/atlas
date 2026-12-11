import { readFile, writeFile } from 'node:fs/promises'
import { copyFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const packagePath = join(here, '..', 'package.json')
const distDir = join(here, '..', 'dist')
const readmePath = join(here, '..', 'npm-readme.md')

const source: {
  name: string
  version: string
  dependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
} = JSON.parse(await readFile(packagePath, 'utf8'))

const dependencies = Object.fromEntries(
  Object.entries(source.dependencies ?? {}).filter(([name]) => !name.startsWith('@dltech/')),
)

const peerDependencies = Object.fromEntries(
  Object.entries(source.peerDependencies ?? {}).filter(([name]) => !name.startsWith('@dltech/')),
)

const hasTypes = existsSync(join(distDir, 'index.d.ts'))
const hasTools = existsSync(join(distDir, 'tools.js'))
const hasToolsTypes = existsSync(join(distDir, 'tools.d.ts'))

const manifest = {
  name: '@byatlas/agent-sdk',
  version: process.env.SDK_VERSION ?? source.version,
  description: 'Run the Atlas agent loop in-process with the Vercel AI SDK.',
  keywords: ['agent', 'ai-sdk', 'llm', 'tools'],
  license: 'MIT',
  homepage: 'https://github.com/dennisofficial/atlas/tree/main/packages/sdk#readme',
  bugs: { url: 'https://github.com/dennisofficial/atlas/issues' },
  type: 'module',
  main: './index.js',
  module: './index.js',
  files: ['index.js', 'index.d.ts', 'tools.js', 'tools.d.ts', 'README.md', 'LICENSE'],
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
  },
  engines: { node: '>=20' },
  dependencies,
  ...(Object.keys(peerDependencies).length === 0 ? {} : { peerDependencies }),
}

await writeFile(join(distDir, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
copyFileSync(readmePath, join(distDir, 'README.md'))
copyFileSync(join(here, '..', 'LICENSE'), join(distDir, 'LICENSE'))
