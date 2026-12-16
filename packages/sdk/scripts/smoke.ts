import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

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
        skipLibCheck: true,
        noEmit: true,
        types: ['node'],
      },
      include: ['consumer.ts', 'examples/**/*.ts'],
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
  ],
  {
    cwd: workdir,
    stdio: 'inherit',
  },
)
const installedDir = join(workdir, 'node_modules', '@byatlas', 'agent-sdk')
const shippedExamples = join(installedDir, 'examples')
cpSync(shippedExamples, join(workdir, 'examples'), { recursive: true })
const tutorial = await Bun.file(join(installedDir, 'docs', 'ci-investigator.md')).text()
const snippets = [...tutorial.matchAll(/^```ts\n([\s\S]*?)^```$/gm)]
if (!snippets.length) throw new Error('The CI investigator tutorial has no TypeScript blocks')
writeFileSync(
  join(workdir, 'examples', 'investigate.ts'),
  snippets.map((match) => match[1]).join('\n'),
)
execFileSync('bunx', ['tsc', '--noEmit', '-p', '.'], { cwd: workdir, stdio: 'inherit' })
const output = execFileSync('node', ['smoke.mjs', installedDir, docsDir], {
  cwd: workdir,
  encoding: 'utf8',
})
process.stdout.write(output)
execFileSync('bun', [join(here, 'ci-investigator-smoke.ts')], { cwd: workdir, stdio: 'inherit' })
