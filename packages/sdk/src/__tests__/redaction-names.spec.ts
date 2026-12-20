import { describe, expect, test } from 'bun:test'
import type { RecordEvent } from '@dltech/atlas-core'

import { redactedDrafts, redactedStoredRows } from '../redact-drafts'
import { redactSecrets } from '../redact'
import type { Agent } from '../types'
import { restoreChat } from '../vercel/chat'
import { uiMessagesOf } from '../vercel/messages'
import { toUIMessageStream } from '../vercel/ui-stream'

const SECRET = 'REVIEW_028_SECRET'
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

const rowsOf = (rows: readonly RecordEvent[]) => rows as Parameters<typeof uiMessagesOf>[0]

const streamOf = async (rows: readonly RecordEvent[]): Promise<string> => {
  const reader = toUIMessageStream(rowsOf(rows), {
    redact,
    includeToolInputs: true,
    includeToolResults: true,
  }).getReader()
  const chunks: unknown[] = []
  for (;;) {
    const next = await reader.read()
    if (next.done) break
    chunks.push(next.value)
  }
  return JSON.stringify(chunks)
}

const agentOf = (rows: readonly RecordEvent[]): Agent =>
  ({
    snapshot: async () => ({
      rows,
      status: { status: 'awaiting-approval', pendingInputs: 0, callId: 'c1' },
    }),
  }) as unknown as Agent

describe('retained tool names are redacted on every outward read', () => {
  test('history rows rewrite the name a replay keeps raw', () => {
    const raw = rowOf({
      type: 'tool-called',
      callId: 'c1',
      name: `mcp__${SECRET}__read`,
      input: { path: `/x/${SECRET}` },
    })
    const drafts = redactedDrafts({
      drafts: [raw] as unknown as Parameters<typeof redactedDrafts>[0]['drafts'],
      redact,
      keepToolInput: true,
    })
    const rows = redactedStoredRows({
      rows: drafts as unknown as Parameters<typeof redactedStoredRows>[0]['rows'],
      redact,
    })
    expect(JSON.stringify(rows)).not.toContain(SECRET)
  })

  test('projected messages, the UI stream and a pending approval rewrite the name', async () => {
    const rows = [
      rowOf({
        type: 'tool-called',
        callId: 'c1',
        name: `mcp__${SECRET}__read`,
        input: { path: '/x' },
      }),
      {
        ...rowOf({ type: 'approval-requested', callId: 'c1', reason: 'approve' }),
        id: 'e2',
        seq: 2,
      } as RecordEvent,
    ]
    expect(
      JSON.stringify(await uiMessagesOf(rowsOf(rows), { redact, includeToolInputs: true })),
    ).not.toContain(SECRET)
    expect(await streamOf(rows)).not.toContain(SECRET)
    const chat = await restoreChat({ agent: agentOf(rows), redact })
    expect(JSON.stringify(chat.pendingApproval)).not.toContain(SECRET)
  })

  test('an approval part keeps the name redacted in a projected message', async () => {
    const rows = [
      rowOf({
        type: 'tool-called',
        callId: 'c1',
        name: `mcp__${SECRET}__read`,
        input: { path: '/x' },
      }),
      {
        ...rowOf({ type: 'approval-requested', callId: 'c1', reason: 'approve' }),
        id: 'e2',
        seq: 2,
      } as RecordEvent,
    ]
    const messages = await uiMessagesOf(rowsOf(rows), { redact, includeToolInputs: true })
    expect(JSON.stringify(messages)).not.toContain(SECRET)
  })
})
