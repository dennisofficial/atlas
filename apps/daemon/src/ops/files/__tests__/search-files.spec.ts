import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { searchFiles } from '../search-files'

const FILES = [
  '.gitignore',
  '.env',
  '.env.example',
  'src/files-tab.tsx',
  'electron/forge.env.d.ts',
  'node_modules/x/.env',
  'dist/bundle.js',
]

const writeTree = async (args: { root: string; files: readonly string[] }): Promise<void> => {
  for (const file of args.files) {
    const path = join(args.root, file)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, file === '.gitignore' ? '.env\nnode_modules/\ndist/\n' : 'x')
  }
}

const search = async (args: {
  cwd: string
  query: string
  limit?: number
  walkEntryLimit?: number
}) =>
  await searchFiles({
    op: { op: 'searchFiles', cwd: args.cwd, query: args.query, limit: args.limit ?? 50 },
    env: process.env,
    signal: new AbortController().signal,
    ...(args.walkEntryLimit === undefined ? {} : { walkEntryLimit: args.walkEntryLimit }),
  })

describe('searchFiles', () => {
  let root = ''

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'atlas-search-files-'))
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  const makeRepo = async (): Promise<void> => {
    await writeTree({ root, files: FILES })
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: root })
  }

  it('ranks the exact dotfile first and includes gitignored files but not ignored directories', async () => {
    await makeRepo()

    const { paths } = await search({ cwd: root, query: '.env' })
    const found = paths.map((entry) => entry.path)

    expect(found[0]).toBe('.env')
    expect(found).toContain('.env.example')
    expect(found).toContain('electron/forge.env.d.ts')
    expect(found).not.toContain('node_modules/x/.env')
  })

  it('returns highlight positions for the matched characters', async () => {
    await makeRepo()

    const { paths } = await search({ cwd: root, query: '.env' })

    expect(paths[0]).toEqual({ path: '.env', positions: [0, 1, 2, 3] })
  })

  it('matches fuzzily', async () => {
    await makeRepo()

    const { paths } = await search({ cwd: root, query: 'fstab' })

    expect(paths.map((entry) => entry.path)).toEqual(['src/files-tab.tsx'])
  })

  it('never lists ignored directories such as dist', async () => {
    await makeRepo()

    const { paths } = await search({ cwd: root, query: 'bundle' })

    expect(paths).toEqual([])
  })

  it('truncates at the limit', async () => {
    await makeRepo()

    const result = await search({ cwd: root, query: 'e', limit: 1 })

    expect(result.paths).toHaveLength(1)
    expect(result.truncated).toBe(true)
  })

  it('falls back to a directory walk outside a git repository', async () => {
    await writeTree({ root, files: FILES })

    const { paths } = await search({ cwd: root, query: '.env' })
    const found = paths.map((entry) => entry.path)

    expect(found[0]).toBe('.env')
    expect(found).toContain('.env.example')
    expect(found).not.toContain('node_modules/x/.env')
  })

  it('stops the directory walk at the entry limit and reports truncation', async () => {
    await writeTree({ root, files: ['a.txt', 'b.txt', 'c.txt', 'd.txt', 'e.txt'] })

    const capped = await search({ cwd: root, query: 'txt', walkEntryLimit: 3 })
    const whole = await search({ cwd: root, query: 'txt' })

    expect(capped.paths).toHaveLength(3)
    expect(capped.truncated).toBe(true)
    expect(whole.paths).toHaveLength(5)
    expect(whole.truncated).toBe(false)
  })

  it('fails when the directory is missing', async () => {
    await expect(search({ cwd: join(root, 'missing'), query: 'x' })).rejects.toThrow()
  })
})
