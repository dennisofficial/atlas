import { batchRowsOf } from '../remote/server'
import type { DurableLogRow, RemoteBatch, RemoteEvent } from '../remote/types'
import { toUIMessageStream } from '../vercel/ui-stream'

export const row = (
  seq: number,
  text = `text ${seq}`,
): DurableLogRow & Record<string, unknown> => ({
  type: 'assistant-said',
  id: `row-${String(seq)}`,
  seq,
  threadId: 't1',
  runId: 'r1',
  depth: 0,
  at: '2026-12-20T00:00:00.000Z',
  parts: [{ type: 'text', text }],
})

export const delta = (text: string): RemoteEvent =>
  ({
    type: 'chunk',
    key: { runId: 'r1', step: 0, attempt: 0 },
    chunk: { type: 'text-delta', id: 'p1', text },
  }) as unknown as RemoteEvent

export const ended: RemoteEvent = {
  type: 'turn-end',
  outcome: { status: 'completed', runId: 'r1' },
} as unknown as RemoteEvent

export const source = async function* (events: readonly RemoteEvent[]) {
  yield* events
}

export const chunksOf = async (events: readonly RemoteEvent[]) => {
  const chunks: Array<{ type: string }> = []
  for await (const chunk of toUIMessageStream(source(events))) chunks.push(chunk)
  return chunks
}

export const drawnOf = async (events: readonly RemoteEvent[]): Promise<string> =>
  (await chunksOf(events))
    .filter((chunk) => chunk.type === 'text-delta')
    .map((chunk) => (chunk as { delta?: string }).delta ?? '')
    .join('')

export const storeOf = () => {
  const events: RemoteEvent[] = []
  const ids = new Set<string>()
  return {
    events,
    fetch: async (_input: string | URL | Request, init?: RequestInit) => {
      for (const item of batchRowsOf(JSON.parse(String(init?.body)) as RemoteBatch)) {
        if (ids.has(item.id)) continue
        ids.add(item.id)
        events.push(item.event)
      }
      return Response.json({ stored: true })
    },
  }
}

const importPath = new URL('../remote/durable-sink.ts', import.meta.url).pathname

export const childExits = async (program: string) => {
  const child = Bun.spawn(
    ['bun', '-e', `import {durableEventSink} from '${importPath}'; ${program}`],
    { stdout: 'pipe', stderr: 'pipe' },
  )
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<string>((resolve) => {
    timer = setTimeout(() => {
      child.kill()
      resolve('timed out')
    }, 2500)
  })
  const result = await Promise.race([
    child.exited.then((code) => `exited ${String(code)}`),
    timeout,
  ])
  if (timer !== undefined) clearTimeout(timer)
  await child.exited
  return {
    result,
    stdout: await new Response(child.stdout).text(),
    stderr: await new Response(child.stderr).text(),
  }
}
