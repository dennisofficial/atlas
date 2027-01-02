import { renameSync } from 'node:fs'
import {
  type FileHandle,
  appendFile,
  mkdir,
  open,
  readFile,
  readdir,
  rm,
  stat,
} from 'node:fs/promises'
import { join } from 'node:path'

import { markDiskFull } from './disk-full-mark'

import {
  CALL_RETENTION,
  ECallJournalState,
  type CallJournal,
  type CallStore,
  parseCallJournal,
} from '@dltech/atlas-protocol/engine'

const PRUNE_STAT_LIMIT = 32
const PRUNE_REMOVE_LIMIT = 8

export type CallEntry = { dir: string; name: string; mtimeMs: number; bytes: number }

const isMissing = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT'

const isDiskFull = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'ENOSPC'

export const DISK_RESERVE_FILE = 'disk-reserve'

const writeSynced = async (args: { path: string; content: string }): Promise<void> => {
  let handle: FileHandle | undefined
  try {
    handle = await open(args.path, 'w')
    await handle.writeFile(args.content)
    await handle.sync()
  } finally {
    await handle?.close()
  }
}

const syncDirectory = async (path: string): Promise<void> => {
  let handle: FileHandle | undefined
  try {
    handle = await open(path, 'r')
    await handle.sync()
  } finally {
    await handle?.close()
  }
}

export const daemonHomeFromEnv = (env: Record<string, string | undefined>): string => {
  const explicit = env.ATLAS_DAEMON_HOME
  if (explicit !== undefined && explicit !== '') return explicit
  const home = env.HOME
  if (home === undefined || home === '')
    throw new Error('neither ATLAS_DAEMON_HOME nor HOME is set')
  return join(home, '.atlas-daemon')
}

const statOrUndefined = async (path: string) => {
  try {
    return await stat(path)
  } catch (error) {
    if (isMissing(error)) return undefined
    throw error
  }
}

const entryOf = async (args: { dir: string; name: string }): Promise<CallEntry | undefined> => {
  const files = await Promise.all([
    statOrUndefined(join(args.dir, 'state.json')),
    statOrUndefined(join(args.dir, 'output.bin')),
  ])
  const present = files.filter((file) => file !== undefined)
  if (present.length > 0) {
    return {
      ...args,
      mtimeMs: Math.max(...present.map((file) => file.mtimeMs)),
      bytes: present.reduce((sum, file) => sum + file.size, 0),
    }
  }
  const own = await statOrUndefined(args.dir)
  return own === undefined ? undefined : { ...args, mtimeMs: own.mtimeMs, bytes: 0 }
}

export const writeWithReserve = async (args: {
  home: string
  write: () => Promise<void>
}): Promise<void> => {
  try {
    await args.write()
  } catch (error) {
    if (!isDiskFull(error)) throw error
    markDiskFull(Date.now())
    const reserve = join(args.home, DISK_RESERVE_FILE)
    if ((await statOrUndefined(reserve)) === undefined) throw error
    await rm(reserve, { force: true })
    await args.write()
  }
}

const removeDir = (dir: string): Promise<void> => rm(dir, { recursive: true, force: true })

const eachWithin = async <T>(args: {
  items: readonly T[]
  limit: number
  work(item: T): Promise<void>
}): Promise<void> => {
  let next = 0
  const workers = Array.from({ length: Math.min(args.limit, args.items.length) }, async () => {
    for (;;) {
      const index = next
      next += 1
      if (index >= args.items.length) return
      const item = args.items[index]
      if (item === undefined) return
      await args.work(item)
    }
  })
  await Promise.all(workers)
}

export const doomedOf = (args: {
  entries: readonly CallEntry[]
  cutoff: number
  maxBytes: number
}): readonly CallEntry[] => {
  const doomed: CallEntry[] = []
  let total = 0
  let overBudget = false
  for (const [index, entry] of args.entries.entries()) {
    const keep =
      entry.mtimeMs >= args.cutoff &&
      !overBudget &&
      (index === 0 || total + entry.bytes <= args.maxBytes)
    if (keep) {
      total += entry.bytes
      continue
    }
    if (entry.mtimeMs >= args.cutoff) overBudget = true
    doomed.push(entry)
  }
  return doomed
}

export class DiskCallStore implements CallStore {
  private readonly sealed = new Set<string>()

  constructor(
    private readonly home: string,
    private readonly limits: { maxAgeMs?: number; maxBytes?: number } = {},
  ) {}

  private dirOf(key: string): string {
    return join(this.home, 'calls', key)
  }

  async prune(args: { isLive?: ((key: string) => boolean) | undefined } = {}): Promise<void> {
    const root = join(this.home, 'calls')
    await mkdir(root, { recursive: true })
    const cutoff = Date.now() - (this.limits.maxAgeMs ?? CALL_RETENTION.maxAgeMs)
    const maxBytes = this.limits.maxBytes ?? CALL_RETENTION.maxBytes
    const names = (await readdir(root, { withFileTypes: true }))
      .filter((dirent) => dirent.isDirectory())
      .map((dirent) => dirent.name)
    const entries: CallEntry[] = []
    await eachWithin({
      items: names,
      limit: PRUNE_STAT_LIMIT,
      work: async (name) => {
        const entry = await entryOf({ dir: join(root, name), name })
        if (entry !== undefined) entries.push(entry)
      },
    })
    entries.sort((a, b) => b.mtimeMs - a.mtimeMs || (a.name < b.name ? -1 : 1))
    const doomed = doomedOf({ entries, cutoff, maxBytes })
    await eachWithin({
      items: doomed,
      limit: PRUNE_REMOVE_LIMIT,
      work: (entry) => this.removeIfIdle({ entry, isLive: args.isLive }),
    })
  }

  private async removeIfIdle(args: {
    entry: CallEntry
    isLive?: ((key: string) => boolean) | undefined
  }): Promise<void> {
    if (args.isLive?.(args.entry.name) === true) return
    const again = await entryOf({ dir: args.entry.dir, name: args.entry.name })
    if (again === undefined) return
    if (again.mtimeMs !== args.entry.mtimeMs || again.bytes !== args.entry.bytes) return
    if (args.isLive?.(args.entry.name) === true) return
    await removeDir(args.entry.dir)
  }

  async readState(args: { key: string }): Promise<CallJournal | undefined> {
    try {
      const text = await readFile(join(this.dirOf(args.key), 'state.json'), 'utf8')
      return parseCallJournal(JSON.parse(text))
    } catch (error) {
      if (isMissing(error) || error instanceof SyntaxError) return undefined
      throw error
    }
  }

  seal(args: { key: string }): void {
    this.sealed.add(args.key)
  }

  async writeState(args: { key: string; journal: CallJournal }): Promise<void> {
    await writeWithReserve({ home: this.home, write: () => this.writeStateOnce(args) })
  }

  private async writeStateOnce(args: { key: string; journal: CallJournal }): Promise<void> {
    const dir = this.dirOf(args.key)
    await mkdir(dir, { recursive: true })
    const staging = join(dir, `state.json.${args.journal.state}.tmp`)
    await writeSynced({ path: staging, content: JSON.stringify(args.journal) })
    if (args.journal.state === ECallJournalState.Running && this.sealed.has(args.key)) {
      await rm(staging, { force: true })
      return
    }
    renameSync(staging, join(dir, 'state.json'))
    await syncDirectory(dir)
  }

  outputPath(key: string): string {
    return join(this.dirOf(key), 'output.bin')
  }

  async listRunning(): Promise<readonly { key: string; journal: CallJournal }[]> {
    const names = await readdir(join(this.home, 'calls')).catch((error: unknown) => {
      if (isMissing(error)) return []
      throw error
    })
    const running: { key: string; journal: CallJournal }[] = []
    await eachWithin({
      items: names,
      limit: PRUNE_STAT_LIMIT,
      work: async (key) => {
        const journal = await this.readState({ key }).catch(() => undefined)
        if (journal?.state === ECallJournalState.Running) running.push({ key, journal })
      },
    })
    return running
  }

  async appendOutput(args: { key: string; bytes: Uint8Array }): Promise<void> {
    await writeWithReserve({
      home: this.home,
      write: () => appendFile(this.outputPath(args.key), args.bytes),
    })
  }

  async readOutput(args: { key: string; offset: number }): Promise<Uint8Array> {
    let handle: FileHandle | undefined
    try {
      handle = await open(this.outputPath(args.key), 'r')
      const { size } = await handle.stat()
      const bytes = new Uint8Array(Math.max(0, size - args.offset))
      let filled = 0
      while (filled < bytes.length) {
        const { bytesRead } = await handle.read(
          bytes,
          filled,
          bytes.length - filled,
          args.offset + filled,
        )
        if (bytesRead === 0) break
        filled += bytesRead
      }
      return bytes.subarray(0, filled)
    } catch (error) {
      if (isMissing(error)) return new Uint8Array()
      throw error
    } finally {
      await handle?.close()
    }
  }

  async remove(args: { key: string }): Promise<void> {
    await rm(this.dirOf(args.key), { recursive: true, force: true })
  }
}
