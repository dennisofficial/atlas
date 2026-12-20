import { describe, expect, test } from 'bun:test'

import type { AgentEvent } from '../events'
import {
  applyEventPolicy,
  applyEventPolicyToEvents,
  applyEventPolicyToRows,
  type EventPolicy,
} from '../event-policy'
import { restoreChat } from '../vercel/chat'
import { uiMessagesOf } from '../vercel/messages'
import type { Agent } from '../types'
import type { ChatPart } from '../vercel/chat-types'
import type { RemoteEvent } from '../remote/types'
import type { RecordEvent } from '@dltech/atlas-core'
import { resourceFingerprintOf } from '@dltech/atlas-core'
import { PHI, postedOf, rowOf, wrapped } from './event-policy-fixture'

const STRICT: EventPolicy = {
  includeToolInputs: false,
  includeToolResults: false,
  includeReasoning: false,
  includeUserMessages: false,
  includeErrorText: false,
  includeAssistantText: false,
  includePaths: false,
}

const sentinel = `ROUND3C_PHI_${PHI}`

const agentOfRows = (rows: RecordEvent[]): Agent =>
  ({
    snapshot: async () => ({ rows, status: { status: 'completed', pendingInputs: 0 } }),
  }) as unknown as Agent

const pathCases = [
  {
    type: 'context-loaded',
    slot: 'nested-instructions',
    key: `/vm/${sentinel}/AGENTS.md`,
    content: 'stay',
  },
  { type: 'branches-observed', repo: '/safe', head: sentinel, branches: [], worktrees: [] },
  { type: 'branches-observed', repo: `/vm/${sentinel}`, head: 'main', branches: [], worktrees: [] },
  { type: 'directory-changed', path: '/safe', repo: `/vm/${sentinel}` },
  {
    type: 'resource-loaded',
    resource: 'instructions',
    fingerprint: resourceFingerprintOf({
      instance: 'i1',
      seq: 1,
      cloud: 'c1',
      directory: `/vm/${sentinel}`,
    }),
    value: {},
  },
]

const partsOf = (messages: readonly { parts: readonly ChatPart[] }[]): ChatPart[] =>
  messages.flatMap((message) => message.parts)

describe('a strict policy withholds every path and branch field', () => {
  for (const [index, body] of pathCases.entries()) {
    for (const entry of ['row', 'live', 'events', 'flat-post', 'wrapped-post'] as const) {
      test(`${index} ${body.type} ${entry}`, async () => {
        const row = rowOf(body)
        const event = wrapped(row) as AgentEvent
        const value =
          entry === 'row'
            ? applyEventPolicyToRows({ rows: [row], policy: STRICT })
            : entry === 'live'
              ? applyEventPolicy(STRICT)(event)
              : entry === 'events'
                ? applyEventPolicyToEvents({ events: [event], policy: STRICT })
                : await postedOf(
                    entry === 'flat-post' ? (row as RemoteEvent) : wrapped(row),
                    STRICT,
                  )
        expect(JSON.stringify(value)).not.toContain(sentinel)
      })
    }
  }

  test('a non-path context slot keeps its opaque key', () => {
    const rows = applyEventPolicyToRows({
      rows: [rowOf({ type: 'context-loaded', slot: 'skill', key: 'atlas', content: 'stay' })],
      policy: STRICT,
    })
    expect(rows[0]).toMatchObject({ slot: 'skill', key: 'atlas' })
  })

  test('an unknown context slot withholds its key', () => {
    const rows = applyEventPolicyToRows({
      rows: [
        rowOf({
          type: 'context-loaded',
          slot: 'plugin-notes',
          key: `/vm/${sentinel}`,
          content: 'x',
        }),
      ],
      policy: STRICT,
    })
    expect(JSON.stringify(rows)).not.toContain(sentinel)
    expect(rows[0]).toMatchObject({ slot: 'plugin-notes' })
  })

  test('an included path policy keeps the head, repo and fingerprint', () => {
    const policy = { ...STRICT, includePaths: true }
    const rows = applyEventPolicyToRows({
      rows: [
        rowOf({
          type: 'branches-observed',
          repo: sentinel,
          head: sentinel,
          branches: [],
          worktrees: [],
        }),
        rowOf({ type: 'directory-changed', path: '/safe', repo: sentinel }),
      ],
      policy,
    })
    expect(rows[0]).toMatchObject({ repo: sentinel, head: sentinel })
    expect(rows[1]).toMatchObject({ repo: sentinel })
  })
})

const deniedRows = (policy: EventPolicy): RecordEvent[] =>
  applyEventPolicyToRows({
    rows: [
      rowOf({ type: 'tool-called', callId: 'c1', name: 'bash', ordinal: 0, input: sentinel }),
      rowOf({ type: 'tool-denied', callId: 'c1', name: 'bash', reason: sentinel }),
    ],
    policy,
  })

describe('a withheld denial reason keeps the denied state', () => {
  test('restoreChat still renders output-denied', async () => {
    const restored = await restoreChat({ agent: agentOfRows(deniedRows(STRICT)) })
    expect(partsOf(restored.messages)).toContainEqual(
      expect.objectContaining({ type: 'dynamic-tool', state: 'output-denied' }),
    )
  })

  test('uiMessagesOf still renders output-denied', async () => {
    const messages = await uiMessagesOf(deniedRows(STRICT))
    expect(partsOf(messages)).toContainEqual(
      expect.objectContaining({ type: 'dynamic-tool', state: 'output-denied' }),
    )
  })

  test('the policy row keeps the denied kind without the prose', () => {
    const denied = deniedRows(STRICT)[1]
    expect(denied).toMatchObject({ type: 'tool-denied', callId: 'c1' })
    expect(JSON.stringify(denied)).not.toContain(sentinel)
  })
})

test('includeReasoning keeps stored reasoning when assistant text is withheld', () => {
  const rows = applyEventPolicyToRows({
    rows: [
      rowOf({
        type: 'assistant-said',
        parts: [
          { type: 'reasoning', text: 'approved reasoning' },
          { type: 'text', text: sentinel },
        ],
      }),
    ],
    policy: { ...STRICT, includeReasoning: true },
  })
  expect(rows).toMatchObject([
    {
      parts: [
        { type: 'reasoning', text: 'approved reasoning' },
        { type: 'text', text: '' },
      ],
    },
  ])
})

test('includeReasoning keeps live reasoning when assistant text is withheld', () => {
  const events = applyEventPolicy({ ...STRICT, includeReasoning: true })({
    type: 'chunk',
    key: { runId: 'r1', step: 1, attempt: 0 },
    chunk: { type: 'reasoning-delta', id: 'thinking', text: 'approved reasoning' },
  } as unknown as AgentEvent)
  expect(events).toMatchObject([{ chunk: { text: 'approved reasoning' } }])
})

test('a finish chunk projects its usage instead of copying it', async () => {
  const event = {
    type: 'chunk',
    key: { runId: 'r1', step: 1, attempt: 0 },
    chunk: {
      type: 'finish',
      reason: 'stop',
      usage: { inputTokens: 1, outputTokens: 2, newProviderPayload: sentinel },
    },
  } as unknown as RemoteEvent
  expect(await postedOf(event, STRICT)).not.toContain(sentinel)
})

test('a waiting outcome projects its nested episode instead of copying it', async () => {
  const event = {
    type: 'turn-end',
    outcome: {
      status: 'waiting-for-model',
      runId: 'r1',
      waiting: {
        episode: {
          kind: 'credential',
          key: { accountId: 'a1', providerId: 'p1', modelId: 'm1' },
          generation: 1,
          newProviderPayload: sentinel,
        },
        cause: 'availability',
        providerId: 'p1',
        accountId: 'a1',
        modelId: 'm1',
        reason: null,
        resetAt: null,
        affectedThreadIds: ['t1'],
      },
    },
  } as unknown as RemoteEvent
  expect(await postedOf(event, STRICT)).not.toContain(sentinel)
})
