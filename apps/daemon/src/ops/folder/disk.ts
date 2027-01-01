import { createHash } from 'node:crypto'
import { createReadStream, type BigIntStats } from 'node:fs'
import { lstat, mkdir, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

const SKIPPED_DIRECTORIES: ReadonlySet<string> = new Set(['.git', 'node_modules'])
const STAGED_BY_SYNC = /^\.atlas-folder-[0-9a-f]{16}\.tmp$/
const STAGED_BY_ATLAS = /^\.atlas-(?:folder-)?[0-9a-f]{16}\.tmp$/
const SETTLED_AFTER_MS = 50

export const ASIDE_DIRECTORY = /^\.atlas-aside-[0-9a-f]{16}$/

export type LocalFile = { stamp: string; mode: number }

export type LocalScan = {
  files: ReadonlyMap<string, LocalFile>
  links: readonly string[]
}

const stampOf = (stat: BigIntStats): string =>
  `${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`

const localOf = (stat: BigIntStats): LocalFile => ({
  stamp: stampOf(stat),
  mode: Number(stat.mode) & 0o777,
})

export const hasCode = (args: { error: unknown; codes: readonly string[] }): boolean =>
  args.error instanceof Error &&
  'code' in args.error &&
  typeof args.error.code === 'string' &&
  args.codes.includes(args.error.code)

const isMissing = (error: unknown): boolean => hasCode({ error, codes: ['ENOENT', 'ENOTDIR'] })

export const unlessMissing = async <T>(work: () => Promise<T>): Promise<T | null> => {
  try {
    return await work()
  } catch (error) {
    if (isMissing(error)) return null
    throw error
  }
}

export const isSafePath = (path: string): boolean =>
  !path.includes('\0') &&
  path.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..')

export const ensureRoot = async (root: string): Promise<string> => {
  await mkdir(root, { recursive: true })
  const stat = await lstat(root, { bigint: true })
  return `${stat.ino}:${stat.birthtimeNs}`
}

export const scanFolder = async (root: string): Promise<LocalScan> => {
  const files = new Map<string, LocalFile>()
  const links: string[] = []
  const visit = async (directory: string): Promise<void> => {
    const found = await unlessMissing(() => readdir(join(root, directory), { withFileTypes: true }))
    for (const entry of found ?? []) {
      const path = directory === '' ? entry.name : `${directory}/${entry.name}`
      if (entry.isDirectory()) {
        const skipped = SKIPPED_DIRECTORIES.has(entry.name) || ASIDE_DIRECTORY.test(path)
        if (!skipped) await visit(path)
        continue
      }
      if (STAGED_BY_ATLAS.test(entry.name)) continue
      if (entry.isSymbolicLink()) links.push(path)
      if (!entry.isFile()) continue
      const stat = await unlessMissing(() => lstat(join(root, path), { bigint: true }))
      if (stat !== null) files.set(path, localOf(stat))
    }
  }
  await visit('')
  return { files, links }
}

export const removeStaged = async (root: string): Promise<void> => {
  const names = await readdir(root)
  await Promise.all(
    names
      .filter((name) => STAGED_BY_SYNC.test(name))
      .map((name) => rm(join(root, name), { force: true })),
  )
}

export type HashedFile = { md5: string; mode: number; stamp: string | null; stable: boolean }

const md5Of = async (path: string): Promise<string> => {
  const hash = createHash('md5')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex')
}

export const hashFile = async (args: {
  root: string
  path: string
}): Promise<HashedFile | null> => {
  const target = join(args.root, args.path)
  return await unlessMissing(async () => {
    const before = await lstat(target, { bigint: true })
    if (!before.isFile()) return null
    const md5 = await md5Of(target)
    const after = await lstat(target, { bigint: true })
    const stable = stampOf(before) === stampOf(after)
    const settled = stable && Math.abs(Date.now() - Number(after.ctimeMs)) > SETTLED_AFTER_MS
    return {
      md5,
      mode: Number(after.mode) & 0o777,
      stamp: settled ? stampOf(after) : null,
      stable,
    }
  })
}
