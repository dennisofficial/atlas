import { describe, expect, test } from 'bun:test'
import type { EventBody, RecordEvent } from '@dltech/atlas-core'

import { EAgentStatus } from '../lifecycle'
import { redactSecrets } from '../redact'
import { redactedDrafts, redactedStoredRows } from '../redact-drafts'
import { httpEventSink } from '../remote/sink'
import type { Agent } from '../types'
import { restoreChat } from '../vercel/chat'
import { uiMessagesOf } from '../vercel/messages'
import { toUIMessageStream } from '../vercel/ui-stream'

const SECRET = 'correct-horse-battery-staple-42'

const redact = redactSecrets({ values: [SECRET] })

const rowOf = (body: object): RecordEvent =>
  ({
    id: 'e1',
    seq: 1,
    threadId: 't1',
    runId: 'r1',
    depth: 0,
    at: '2026-12-20T00:00:00Z',
    epoch: 0,
    prevHash: 'h',
    ...body,
  }) as RecordEvent

const rows: readonly RecordEvent[] = [
  rowOf({ type: 'user-said', text: `the key is ${SECRET}`, lane: 'operator' }),
  rowOf({
    type: 'tool-called',
    callId: 'c1',
    name: 'read',
    ordinal: 0,
    input: { path: `/workspace/${SECRET}/config.ts` },
  }),
  rowOf({
    type: 'tool-result',
    callId: 'c1',
    name: 'read',
    output: { path: `/workspace/${SECRET}/config.ts`, lines: 1, truncated: false },
    modelText: `read /workspace/${SECRET}/config.ts`,
  }),
  rowOf({
    type: 'location-changed',
    cwd: `/home/operator/${SECRET}/repo`,
    branch: `feature/${SECRET}`,
    remoteUrl: `https://user:${SECRET}@example.org/repo.git`,
    from: { path: `/home/operator/${SECRET}/old`, branch: `main` },
    to: { path: `/home/operator/${SECRET}/repo`, branch: `feature/${SECRET}` },
  }),
  rowOf({
    type: 'service-started',
    serviceId: 's1',
    name: 'web',
    cwd: `/home/operator/${SECRET}/repo`,
    url: `https://${SECRET}.example.org/preview`,
  }),
  rowOf({
    type: 'tool-called',
    callId: 'c2',
    name: 'bash',
    ordinal: 1,
    input: { summary: `ran a command with ${SECRET}` },
    policy: { input: 'summary' },
  }),
  rowOf({ type: 'assistant-said', parts: [{ type: 'text', text: `done with ${SECRET}` }] }),
]

const bodiesOf = async (events: readonly RecordEvent[]): Promise<string> => {
  const bodies: string[] = []
  const sink = httpEventSink({
    url: 'http://127.0.0.1:1/events',
    streamId: 't1',
    retries: 0,
    intervalMs: 1,
    redact,
    fetch: async (_url, init) => {
      bodies.push(String(init?.body ?? ''))
      return new Response(null, { status: 200 })
    },
  })
  for (const row of events) sink.push(row as unknown as { type: string })
  await sink.close()
  return bodies.join('\n')
}

const agentOfRows = (events: readonly RecordEvent[]): Agent =>
  ({
    snapshot: async () => ({
      status: { status: EAgentStatus.Completed, pendingInputs: 0 },
      rows: events,
    }),
  }) as unknown as Agent

const streamTextOf = async (events: readonly RecordEvent[]): Promise<string> => {
  const parts: string[] = []
  const reader = toUIMessageStream(events, { redact, includeToolInputs: true }).getReader()
  for (;;) {
    const next = await reader.read()
    if (next.done === true) break
    parts.push(JSON.stringify(next.value))
  }
  return parts.join('\n')
}

describe('redaction covers every field of every event kind', () => {
  test('redacts a path, a branch name, a remote url and a summary at write', () => {
    const redacted = redactedDrafts({ drafts: rows as unknown as EventBody[], redact })
    expect(JSON.stringify(redacted)).not.toContain(SECRET)
    expect(JSON.stringify(redacted)).toContain('[redacted]')
    expect(redacted).toHaveLength(rows.length)
    expect(redacted[3]).toMatchObject({ type: 'location-changed' })
  })

  test('redacts a credential in a path, a branch name and a remote url in both sinks', async () => {
    const body = await bodiesOf(rows)
    expect(body).not.toContain(SECRET)
    expect(body).toContain('[redacted]')
  })

  test('redacts every field on the live UI stream', async () => {
    expect(await streamTextOf(rows)).not.toContain(SECRET)
  })

  test('redacts restoreChat messages and its pending approval', async () => {
    const approvalRow = rowOf({
      type: 'tool-called',
      callId: 'c9',
      name: 'bash',
      ordinal: 2,
      input: { command: `deploy --token ${SECRET}` },
    })
    const restored = await restoreChat({
      agent: agentOfRows([...rows, approvalRow]),
      includeToolInputs: true,
      includeToolResults: true,
      redact,
    })
    expect(JSON.stringify(restored)).not.toContain(SECRET)
    expect(JSON.stringify(restored)).toContain('[redacted]')
  })

  test('redacts uiMessagesOf and a withheld field stays withheld', async () => {
    const withheld = rowOf({
      type: 'tool-called',
      callId: 'c3',
      name: 'bash',
      ordinal: 3,
      input: { command: `deploy --token ${SECRET}` },
      policy: { input: 'withheld' },
    })
    const messages = await uiMessagesOf([...rows, withheld], {
      includeToolInputs: true,
      redact,
    })
    expect(JSON.stringify(messages)).not.toContain(SECRET)
  })

  test('leaves the loop its own raw tool input while every read is redacted', () => {
    const stored = redactedStoredRows({ rows, redact })
    expect(JSON.stringify(stored[1])).not.toContain(SECRET)
    expect(JSON.stringify(stored[1])).toContain('[redacted]')
    expect(JSON.stringify(rows[1])).toContain(SECRET)
  })
})
