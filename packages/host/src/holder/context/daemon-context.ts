import type { FileStat, FileSystemEntry } from '@dltech/atlas-core'

import { pooledMap } from '../crew/pooled-map'

export const CONTEXT_SCAN_LIMIT = 2_000

export const CONTEXT_READS_AT_ONCE = 32

export type ContextReader = {
  readDirectory(args: { path: string }): Promise<readonly FileSystemEntry[]>
  stat(args: { path: string }): Promise<FileStat>
}

export type ScannedFile = { path: string; size: number; mtimeMs: number }

export type ContextScan = {
  files: readonly ScannedFile[]
  complete: boolean
  incompleteDirs: readonly string[]
}

const joinPath = (root: string, relative: string): string =>
  root.endsWith('/') ? `${root}${relative}` : `${root}/${relative}`

export const contextFilePathOf = (args: { root: string; path: string }): string =>
  joinPath(args.root, args.path)

type StatOutcome = { size: number; mtimeMs: number } | 'unreadable' | 'skipped'

const statOfFile = async (args: {
  files: ContextReader
  absolute: string
}): Promise<StatOutcome> => {
  const stat = await args.files.stat({ path: args.absolute }).catch(() => 'unreadable' as const)
  if (stat === 'unreadable') return 'unreadable'
  if (!stat.isFile()) return 'skipped'
  return { size: stat.size, mtimeMs: stat.mtimeMs }
}

type Directory = { path: string; prefix: string }

type Listing = { files: { path: string; prefix: string }[]; incomplete: string[]; capped: boolean }

const entriesOf = async (args: {
  files: ContextReader
  directory: Directory
}): Promise<readonly FileSystemEntry[] | 'unreadable'> => {
  const { path, prefix } = args.directory
  return args.files.readDirectory({ path }).catch((error: unknown) => {
    if (prefix === '') throw error
    return 'unreadable' as const
  })
}

const listShallowFirst = async (args: { files: ContextReader; root: string }): Promise<Listing> => {
  const listing: Listing = { files: [], incomplete: [], capped: false }
  let level: Directory[] = [{ path: args.root, prefix: '' }]
  while (level.length > 0) {
    const listed = await pooledMap({
      items: level,
      limit: CONTEXT_READS_AT_ONCE,
      work: async (directory) => ({
        directory,
        entries: await entriesOf({ files: args.files, directory }),
      }),
    })
    level = []
    for (const { directory, entries } of listed) {
      if (entries === 'unreadable') {
        listing.incomplete.push(directory.prefix)
        continue
      }
      for (const entry of entries) {
        const path = `${directory.prefix}${entry.name}`
        if (entry.isDirectory()) {
          level.push({ path: joinPath(directory.path, entry.name), prefix: `${path}/` })
          continue
        }
        if (!entry.isFile()) continue
        if (listing.files.length >= CONTEXT_SCAN_LIMIT) return { ...listing, capped: true }
        listing.files.push({ path, prefix: directory.prefix })
      }
    }
  }
  return listing
}

export const scanContextDir = async (args: {
  files: ContextReader
  root: string
}): Promise<ContextScan> => {
  const listing = await listShallowFirst(args)
  const stats = await pooledMap({
    items: listing.files,
    limit: CONTEXT_READS_AT_ONCE,
    work: async ({ path, prefix }) => ({
      path,
      prefix,
      stat: await statOfFile({ files: args.files, absolute: joinPath(args.root, path) }),
    }),
  })
  const files: ScannedFile[] = []
  const incomplete = new Set(listing.incomplete)
  for (const { path, prefix, stat } of stats) {
    if (stat === 'unreadable') incomplete.add(prefix)
    else if (stat !== 'skipped') files.push({ ...stat, path })
  }
  if (listing.capped) return { files, complete: false, incompleteDirs: [] }
  return { files, complete: incomplete.size === 0, incompleteDirs: [...incomplete] }
}

export const contextRemovableFrom = (args: { scan: ContextScan; path: string }): boolean => {
  if (args.scan.complete) return true
  if (args.scan.incompleteDirs.length === 0) return false
  return !args.scan.incompleteDirs.some((dir) => args.path.startsWith(dir))
}
