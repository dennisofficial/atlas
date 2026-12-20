import { describe, expect, test } from 'bun:test'

import type { AgentEvent } from '../events'
import { applyEventPolicy, applyEventPolicyToEvents, applyEventPolicyToRows } from '../event-policy'
import type { RemoteEvent } from '../remote/types'
import { uiMessagesOf } from '../vercel/messages'
import { PHI, postedOf, rowOf, wrapped } from './event-policy-fixture'

describe('a record-only failure keeps its status and never its diagnostic text', () => {
  for (const body of [
    { type: 'workspace-prepare-failed', inboxHead: 1, reason: PHI },
    { type: 'workspace-prepared', warnings: [PHI], instanceId: 'i1' },
    {
      type: 'workspace-step',
      step: 'clone',
      state: 'failed',
      repos: [{ repo: 'owner/repo', state: 'failed', reason: PHI }],
    },
    { type: 'sandbox-wake-ended', wakeId: 'w1', outcome: 'failed', durationMs: 5, report: PHI },
    {
      type: 'sandbox-wake-ended',
      wakeId: 'w1',
      outcome: 'failed',
      durationMs: 5,
      reason: PHI,
      sandboxReason: PHI,
    },
    { type: 'session-start-failed', inboxHead: 1, permanent: true, reason: PHI },
    { type: 'input-refused', inboxId: 1, reason: PHI },
  ]) {
    test(`${body.type} suppresses it in the post and in the exported rows`, async () => {
      const row = rowOf(body)
      const exported = applyEventPolicyToRows({ rows: [row], policy: { includeErrorText: false } })
      const posted = await postedOf(row as RemoteEvent, { includeErrorText: false })
      expect(posted + JSON.stringify(exported)).not.toContain(PHI)
      expect(JSON.stringify(exported)).toContain(`"type":"${body.type}"`)
    })
  }

  test('a kept warning and a kept repo reason still travel with includeErrorText', () => {
    const warnings = applyEventPolicyToRows({
      rows: [rowOf({ type: 'workspace-prepared', warnings: [PHI] })],
      policy: {},
    })
    expect(JSON.stringify(warnings)).toContain(PHI)
  })
})

describe('a nested array carries only the facts that were approved', () => {
  test('a failed check keeps its name, status and link but no diagnostic text', async () => {
    const row = rowOf({
      type: 'pr-event',
      repo: 'owner/repo',
      prNumber: 1,
      kind: 'verdict',
      url: 'https://github.com/owner/repo/pull/1',
      failedChecks: [
        {
          name: 'test',
          conclusion: 'failure',
          summary: PHI,
          title: PHI,
          annotations: [{ path: 'x.ts', line: 1, message: PHI, title: PHI }],
        },
      ],
    })
    const posted = await postedOf(wrapped(row) as RemoteEvent, { includeErrorText: false })
    expect(posted).not.toContain(PHI)
    expect(posted).toContain('"name":"test"')
    expect(posted).toContain('"url":"https://github.com/owner/repo/pull/1"')
    expect(posted).toContain('"conclusion":"failure"')
  })

  test('an annotation and a summary travel only with includeErrorText', async () => {
    const row = rowOf({
      type: 'pr-event',
      repo: 'owner/repo',
      prNumber: 1,
      kind: 'verdict',
      url: 'https://github.com/owner/repo/pull/1',
      failedChecks: [{ name: 'test', summary: PHI, annotations: [{ message: PHI }] }],
    })
    const posted = await postedOf(wrapped(row) as RemoteEvent, {})
    expect(posted).toContain(PHI)
  })

  test('an annotation path follows includePaths while its message stays', async () => {
    const row = rowOf({
      type: 'pr-event',
      repo: 'owner/repo',
      prNumber: 1,
      kind: 'verdict',
      url: 'https://github.com/owner/repo/pull/1',
      failedChecks: [{ name: 'test', annotations: [{ path: PHI, line: 1, message: 'kept' }] }],
    })
    const posted = await postedOf(wrapped(row) as RemoteEvent, { includePaths: false })
    expect(posted).not.toContain(PHI)
    expect(posted).toContain('"message":"kept"')
  })

  test('assistant parts drop arbitrary provider options', async () => {
    const row = rowOf({
      type: 'assistant-said',
      parts: [
        {
          type: 'text',
          text: 'safe assistant text',
          providerOptions: { anthropic: { rawToolInput: PHI, thinking: { text: PHI } } },
        },
      ],
    })
    const posted = await postedOf(wrapped(row) as RemoteEvent, {})
    expect(posted).not.toContain(PHI)
    expect(posted).toContain('"text":"safe assistant text"')
  })
})

describe('a wrapped record keeps its stamp', () => {
  test('the envelope of the inner event survives the projection', () => {
    const row = rowOf({ type: 'tool-called', callId: 'c1', name: 'read', ordinal: 0, input: PHI })
    const [outward] = applyEventPolicy({})(wrapped(row) as AgentEvent)
    expect(outward).toMatchObject({
      event: { id: 'e1', seq: 1, threadId: 't1', runId: 'r1', at: '2026-12-20T00:00:00Z' },
    })
  })

  test('a live user message keeps its record id and received time', async () => {
    const row = rowOf({ type: 'user-said', text: 'hello', requestId: 'm1' })
    const messages = await uiMessagesOf(
      (async function* () {
        yield* applyEventPolicy({ includeUserMessages: true })(wrapped(row) as AgentEvent)
        yield { type: 'turn-end' }
      })(),
      { includeUserMessages: true },
    )
    const data = messages
      .flatMap((message) => message.parts)
      .find((part) => part.type === 'data-user-message')
    expect(data).toMatchObject({
      data: { id: 'e1', requestId: 'm1', receivedAt: '2026-12-20T00:00:00Z' },
    })
  })
})

describe('an inherited-property kind is an unknown kind', () => {
  for (const entry of [
    'applyEventPolicy',
    'applyEventPolicyToEvents',
    'applyEventPolicyToRows',
    'httpEventSink',
  ] as const) {
    test(`${entry} reduces it to type and stamp`, async () => {
      const row = rowOf({ type: 'constructor', text: PHI })
      let result: unknown
      if (entry === 'applyEventPolicy') result = applyEventPolicy({})(wrapped(row) as AgentEvent)
      if (entry === 'applyEventPolicyToEvents')
        result = applyEventPolicyToEvents({ events: [wrapped(row) as AgentEvent], policy: {} })
      if (entry === 'applyEventPolicyToRows')
        result = applyEventPolicyToRows({ rows: [row], policy: {} })
      if (entry === 'httpEventSink') result = await postedOf(row as RemoteEvent, {})
      expect(JSON.stringify(result)).not.toContain(PHI)
    })
  }
})
