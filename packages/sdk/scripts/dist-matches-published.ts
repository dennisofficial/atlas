import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'

import { changedDistFiles, type FileDigests } from './dist-diff'

const PACKAGE_NAME = '@byatlas/agent-sdk'
const distDir = join(import.meta.dir, '..', 'dist')

function run(args: { cmd: readonly string[]; cwd: string }): string {
  const proc = Bun.spawnSync({ cmd: [...args.cmd], cwd: args.cwd, stdout: 'pipe', stderr: 'pipe' })
  if (proc.exitCode !== 0) {
    throw new Error(`${args.cmd.join(' ')} exited ${proc.exitCode}: ${proc.stderr.toString()}`)
  }
  return proc.stdout.toString()
}

function digestTree(root: string): FileDigests {
  const entries = readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const path = join(entry.parentPath, entry.name)
      const digest = new Bun.CryptoHasher('sha256').update(readFileSync(path)).digest('hex')
      return [relative(root, path), digest] as const
    })
  return Object.fromEntries(entries)
}

function createdDir(path: string): string {
  mkdirSync(path)
  return path
}

function packedDigests(args: { spec: string; workDir: string }): FileDigests {
  const tarball = run({ cmd: ['npm', 'pack', args.spec, '--silent'], cwd: args.workDir }).trim()
  run({ cmd: ['tar', 'xzf', tarball], cwd: args.workDir })
  return digestTree(join(args.workDir, 'package'))
}

const version = process.argv[2]
if (version === undefined) throw new Error('usage: dist-matches-published.ts <published-version>')

const workDir = mkdtempSync(join(tmpdir(), 'sdk-dist-diff-'))
try {
  const builtSource = join(workDir, 'dist')
  cpSync(distDir, builtSource, { recursive: true })

  const changed = changedDistFiles({
    published: packedDigests({
      spec: `${PACKAGE_NAME}@${version}`,
      workDir: createdDir(join(workDir, 'published')),
    }),
    built: packedDigests({ spec: builtSource, workDir: createdDir(join(workDir, 'built')) }),
  })

  console.error(
    changed.length === 0
      ? `the build matches ${PACKAGE_NAME}@${version}`
      : `the build differs from ${PACKAGE_NAME}@${version} in ${changed.join(', ')}`,
  )
  console.log(`unchanged=${changed.length === 0}`)
} finally {
  rmSync(workDir, { recursive: true, force: true })
}
