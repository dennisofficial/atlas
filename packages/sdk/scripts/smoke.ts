import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const distDir = join(here, '..', 'dist')

const packOutput = execFileSync('bun', ['pm', 'pack'], { cwd: distDir, encoding: 'utf8' })
const tarball = packOutput
  .split('\n')
  .map((line) => line.trim())
  .filter((line) => line.endsWith('.tgz'))
  .at(-1)
if (tarball === undefined) throw new Error(`bun pm pack produced no tarball:\n${packOutput}`)

const workdir = mkdtempSync(join(tmpdir(), 'atlas-sdk-smoke-'))
copyFileSync(join(here, 'node-smoke.mjs'), join(workdir, 'smoke.mjs'))
execFileSync('bun', ['add', join(distDir, tarball)], { cwd: workdir, stdio: 'inherit' })
const output = execFileSync('node', ['smoke.mjs'], { cwd: workdir, encoding: 'utf8' })
process.stdout.write(output)
