import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { tutorialFiles } from './tutorial'

const here = dirname(fileURLToPath(import.meta.url))
const distDir = join(here, '..', 'dist')
const docsDir = join(here, '..', 'docs')

const packOutput = execFileSync('bun', ['pm', 'pack'], { cwd: distDir, encoding: 'utf8' })
const tarball = packOutput
  .split('\n')
  .map((line) => line.trim())
  .filter((line) => line.endsWith('.tgz'))
  .at(-1)
if (tarball === undefined) throw new Error(`bun pm pack produced no tarball:\n${packOutput}`)

const workdir = mkdtempSync(join(tmpdir(), 'atlas-sdk-smoke-'))
copyFileSync(join(here, 'node-smoke.mjs'), join(workdir, 'smoke.mjs'))
copyFileSync(join(here, 'consumer.ts'), join(workdir, 'consumer.ts'))
mkdirSync(join(workdir, 'examples'), { recursive: true })
writeFileSync(
  join(workdir, 'examples', 'package.json'),
  `${JSON.stringify({ type: 'module' })}\n`,
  'utf8',
)
writeFileSync(
  join(workdir, 'tsconfig.json'),
  `${JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2022',
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        strict: true,
        skipLibCheck: false,
        noEmit: true,
        jsx: 'react-jsx',
        lib: ['ES2022', 'DOM', 'DOM.Iterable'],
        types: ['node'],
      },
      include: ['consumer.ts', 'examples/**/*.ts', 'examples/**/*.tsx'],
      exclude: [
        'examples/**/web-chat/**',
        'examples/**/headless-react-native.tsx',
        'examples/**/headless-react-native/**',
      ],
    },
    null,
    2,
  )}\n`,
  'utf8',
)
execFileSync('bun', ['add', join(distDir, tarball)], { cwd: workdir, stdio: 'inherit' })
execFileSync(
  'bun',
  [
    'add',
    '-d',
    'typescript',
    '@types/node',
    '@ai-sdk/anthropic',
    '@ai-sdk/openai',
    '@ai-sdk/openai-compatible',
    '@modelcontextprotocol/sdk@1',
    '@vercel/sandbox@5',
    '@ai-sdk/react@4',
    '@opentelemetry/api@^1.10.0',
    '@opentelemetry/sdk-node',
    '@opentelemetry/sdk-trace-base',
    'react@19',
    'react-native@0.88.1',
    '@types/react@19',
    'chat@4',
    '@chat-adapter/slack@4',
    '@chat-adapter/state-memory@4',
    'eve@1',
    '@types/async-retry',
    '@types/retry@^0.12.5',
  ],
  {
    cwd: workdir,
    stdio: 'inherit',
  },
)
const installedDir = join(workdir, 'node_modules', '@byatlas', 'agent-sdk')
const shippedExamples = join(installedDir, 'examples')
cpSync(shippedExamples, join(workdir, 'examples'), { recursive: true })
copyFileSync(join(here, 'web-chat-smoke.ts'), join(workdir, 'examples', 'web-chat-smoke.ts'))
const tutorials = join(workdir, 'examples', 'tutorials')
mkdirSync(tutorials)
const programs = new Set([
  'getting-started.md',
  'coding-agent.md',
  'instructions.md',
  'skills.md',
  'sub-agents.md',
  'subscriptions.md',
  'mcp.md',
  'web.md',
  'headless.md',
  'headless-react.md',
  'headless-react-native.md',
])
for (const name of readdirSync(join(installedDir, 'docs'))) {
  if (!name.endsWith('.md')) continue
  const guide = await Bun.file(join(installedDir, 'docs', name)).text()
  if (!guide.startsWith('# Cookbook:') && !programs.has(name)) continue
  const files = tutorialFiles({ markdown: guide, slug: name.replace(/\.md$/, '') })
  for (const [path, source] of files) {
    const destination = join(tutorials, path)
    mkdirSync(dirname(destination), { recursive: true })
    writeFileSync(destination, source)
  }
}
writeFileSync(
  join(workdir, 'tsconfig.web-chat.json'),
  JSON.stringify({
    extends: './tsconfig.json',
    compilerOptions: { module: 'ESNext', moduleResolution: 'Bundler' },
    include: ['examples/**/web-chat/**/*.ts', 'examples/**/web-chat/**/*.tsx'],
    exclude: [],
  }),
)
writeFileSync(
  join(workdir, 'tsconfig.native.json'),
  JSON.stringify({
    extends: './tsconfig.json',
    compilerOptions: { skipLibCheck: true },
    include: [
      'examples/**/headless-react-native.tsx',
      'examples/**/headless-react-native/**/*.tsx',
    ],
    exclude: [],
  }),
)
for (const config of ['tsconfig.json', 'tsconfig.web-chat.json', 'tsconfig.native.json']) {
  execFileSync('bunx', ['tsc', '--noEmit', '-p', config], { cwd: workdir, stdio: 'inherit' })
}
const output = execFileSync('node', ['smoke.mjs', installedDir, docsDir], {
  cwd: workdir,
  encoding: 'utf8',
})
process.stdout.write(output)
for (const script of ['ci-investigator-smoke.ts', 'cookbook-smoke.ts']) {
  execFileSync('bun', [join(here, script)], { cwd: workdir, stdio: 'inherit' })
}
