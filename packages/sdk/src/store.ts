import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { EventBody, PluginEventBody, Stamped } from '@dltech/atlas-core'

export type StoredEvent = Stamped<EventBody | PluginEventBody>

export type EventStore = {
  readonly kind?: 'memory' | 'file' | 'custom' | undefined
  load(threadId: string): Promise<readonly unknown[]>
  append(args: { threadId: string; events: readonly StoredEvent[] }): Promise<void>
}

export const inMemoryStore = (): EventStore => {
  const byThread = new Map<string, StoredEvent[]>()
  return {
    kind: 'memory',
    load: async (threadId) => [...(byThread.get(threadId) ?? [])],
    append: async ({ threadId, events }) => {
      byThread.set(threadId, [...(byThread.get(threadId) ?? []), ...events])
    },
  }
}

const threadFile = (directory: string, threadId: string): string =>
  join(directory, `${encodeURIComponent(threadId)}.jsonl`)

const parseLines = (raw: string): unknown[] => {
  const rows: unknown[] = []
  for (const line of raw.split('\n')) {
    if (line.trim() === '') continue
    try {
      rows.push(JSON.parse(line))
    } catch {}
  }
  return rows
}

export const fileStore = (directory: string): EventStore => {
  const chains = new Map<string, Promise<unknown>>()
  const write = async (args: {
    threadId: string
    events: readonly StoredEvent[]
  }): Promise<void> => {
    if (args.events.length === 0) return
    await mkdir(directory, { recursive: true })
    const lines = args.events.map((event) => `${JSON.stringify(event)}\n`).join('')
    await appendFile(threadFile(directory, args.threadId), lines, 'utf8')
  }
  return {
    kind: 'file',
    load: async (threadId) => {
      try {
        return parseLines(await readFile(threadFile(directory, threadId), 'utf8'))
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
        throw error
      }
    },
    append: (args) => {
      const previous = chains.get(args.threadId) ?? Promise.resolve()
      const next = previous.then(
        () => write(args),
        () => write(args),
      )
      chains.set(
        args.threadId,
        next.catch(() => undefined),
      )
      return next
    },
  }
}
