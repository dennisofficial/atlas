import { createHash, randomBytes } from 'node:crypto'
import { createReadStream, type BigIntStats } from 'node:fs'
import { link, lstat, mkdir, open, readdir, rename, rm, rmdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

const SKIPPED_DIRECTORIES: ReadonlySet<string> = new Set(['.git', 'node_modules'])
const STAGED_BY_SYNC = /^\.atlas-folder-[0-9a-f]{16}\.tmp$/
const STAGED_BY_ATLAS = /^\.atlas-(?:folder-)?[0-9a-f]{16}\.tmp$/
const SETTLED_AFTER_MS = 50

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

const hasCode = (args: { error: unknown; codes: readonly string[] }): boolean =>
  args.error instanceof Error &&
  'code' in args.error &&
  typeof args.error.code === 'string' &&
  args.codes.includes(args.error.code)

const isMissing = (error: unknown): boolean => hasCode({ error, codes: ['ENOENT', 'ENOTDIR'] })

const unlessMissing = async <T>(work: () => Promise<T>): Promise<T | null> => {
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
        if (!SKIPPED_DIRECTORIES.has(entry.name)) await visit(path)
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

export type HashedFile = { md5: string; mode: number; stamp: string | null }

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
    const settled =
      stampOf(before) === stampOf(after) &&
      Math.abs(Date.now() - Number(after.ctimeMs)) > SETTLED_AFTER_MS
    return { md5, mode: Number(after.mode) & 0o777, stamp: settled ? stampOf(after) : null }
  })
}

const stagedName = (): string => `.atlas-folder-${randomBytes(8).toString('hex')}.tmp`

type Accepts = (md5: string | null) => boolean

const linkIfFree = async (args: { from: string; to: string }): Promise<boolean> => {
  try {
    await link(args.from, args.to)
    return true
  } catch (error) {
    if (hasCode({ error, codes: ['EEXIST'] })) return false
    throw error
  }
}

const assertNotBlocked = async (target: string): Promise<void> => {
  const stat = await unlessMissing(() => lstat(target))
  if (stat !== null && !stat.isFile()) {
    throw new Error('a directory or a link in this sandbox has the same name')
  }
}

const moveAside = async (args: {
  root: string
  path: string
  aside: string
  accepts: Accepts
}): Promise<boolean> => {
  const { root, path, aside, accepts } = args
  const target = join(root, path)
  const seen = await hashFile({ root, path })
  if (!accepts(seen?.md5 ?? null)) return false
  if (seen === null) return true
  await unlessMissing(() => rename(target, join(root, aside)))
  const moved = await hashFile({ root, path: aside })
  if (accepts(moved?.md5 ?? null)) return true
  await linkIfFree({ from: join(root, aside), to: target })
  return false
}

const makeParent = async (target: string): Promise<void> => {
  try {
    await mkdir(dirname(target), { recursive: true })
  } catch (error) {
    if (!hasCode({ error, codes: ['EEXIST', 'ENOTDIR'] })) throw error
    throw new Error('a file in this sandbox has the same name as its directory')
  }
}

export const placeFile = async (args: {
  root: string
  path: string
  bytes: Uint8Array
  mode: number
  accepts: Accepts
}): Promise<boolean> => {
  const { root, path, accepts } = args
  const target = join(root, path)
  const aside = stagedName()
  const staged = join(root, stagedName())
  await makeParent(target)
  await assertNotBlocked(target)
  try {
    await writeFile(staged, args.bytes)
    const handle = await open(staged, 'r')
    try {
      await handle.chmod(args.mode)
      await handle.sync()
    } finally {
      await handle.close()
    }
    if (!(await moveAside({ root, path, aside, accepts }))) return false
    return await linkIfFree({ from: staged, to: target })
  } finally {
    await rm(staged, { force: true })
    await rm(join(root, aside), { force: true })
  }
}

export const removeFile = async (args: {
  root: string
  path: string
  accepts: Accepts
}): Promise<void> => {
  const aside = stagedName()
  const removed = await moveAside({ ...args, aside })
  await rm(join(args.root, aside), { force: true })
  if (!removed) return
  let parent = dirname(args.path)
  while (parent !== '.') {
    try {
      await rmdir(join(args.root, parent))
    } catch {
      return
    }
    parent = dirname(parent)
  }
}
