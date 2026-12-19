import type { AgentEvent } from '../events'
import { remoteHandler } from '../remote/handlers'

export const row = (args: { seq: number; text: string }): AgentEvent =>
  ({
    type: 'event',
    event: {
      type: 'assistant-said',
      parts: [{ type: 'text', text: args.text }],
      id: `evt-${String(args.seq)}`,
      seq: args.seq,
      threadId: 'thread-1',
      runId: 'run-1',
      parentRunId: undefined,
      depth: 0,
      at: '2026-12-19T00:00:00.000Z',
    },
  }) as unknown as AgentEvent

export const turnEnd = {
  type: 'turn-end',
  outcome: { status: 'completed' },
} as unknown as AgentEvent

export type Server = { url: string; stop: () => void }

export const openServers = () => {
  const servers: Server[] = []
  return {
    serve: (options: Parameters<typeof remoteHandler>[0]): Server => {
      const server = Bun.serve({ port: 0, fetch: remoteHandler(options) })
      const entry = { url: server.url.toString().replace(/\/$/, ''), stop: () => server.stop(true) }
      servers.push(entry)
      return entry
    },
    stopAll: () => {
      for (const server of servers.splice(0)) server.stop()
    },
  }
}

export const queueOf = <T>(): {
  push: (value: T) => void
  next: () => Promise<T>
  size: () => number
} => {
  const values: T[] = []
  const waiters: Array<(value: T) => void> = []
  return {
    push(value) {
      const waiter = waiters.shift()
      if (waiter !== undefined) waiter(value)
      else values.push(value)
    },
    next() {
      const value = values.shift()
      if (value !== undefined) return Promise.resolve(value)
      return new Promise<T>((resolve) => waiters.push(resolve))
    },
    size: () => values.length,
  }
}

export const nextBatch = async (queue: {
  next: () => Promise<{ seq: number; events: unknown[]; dropped?: number }>
}) => await queue.next()

export const collectUntilTurnEnd = async function* (events: AsyncIterable<{ type: string }>) {
  for await (const event of events) {
    yield event
    if (event.type === 'turn-end') return
  }
}
