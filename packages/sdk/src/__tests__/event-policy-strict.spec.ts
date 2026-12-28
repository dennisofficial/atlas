import { describe, expect, test } from 'bun:test'

import type { AgentEvent } from '../events'
import { applyEventPolicy, applyEventPolicyToRows, type EventPolicy } from '../event-policy'
import { ALLOWED_TYPES, allowedFieldsOf } from '../event-policy-fields'
import type { RemoteEvent } from '../remote/types'
import { httpEventSink } from '../remote/sink'
import type { Agent } from '../types'
import { restoreChat } from '../vercel/chat'
import { uiMessagesOf } from '../vercel/messages'
import {
  agentOf,
  PHI,
  postedOf,
  pumpOf,
  recorderFetch,
  rowOf,
  wrapped,
} from './event-policy-fixture'
import type { RecordEvent } from '@dltech/atlas-core'

const SENTINEL = 'STRICT_PHI_SHOULD_STAY_IN_VM_20261220'

const STRICT: EventPolicy = {
  includeToolInputs: false,
  includeToolResults: false,
  includeReasoning: false,
  includeUserMessages: false,
  includeErrorText: false,
  includeAssistantText: false,
  includePaths: false,
}

const NOTICE = { id: 'n1', stage: 'wake' }

const ENUM_REASON = new Set([
  'retry-scheduled',
  'model-fell-back',
  'subscription-ended',
  'mcp-task-ended',
])
const LINK_URL = new Set(['pr-event', 'run-event', 'pull-request-linked'])

const CONTENT = new Set([
  'intent',
  'prose',
  'description',
  'report',
  'sandboxReason',
  'path',
  'cwd',
  'root',
  'base',
  'branch',
  'baseBranch',
  'worktreePath',
  'returnTo',
  'logPath',
  'outputPath',
  'remoteUrl',
])

const modelRef = { ref: 'r1', label: 'label' }

const nestedOf = (type: string, field: string): unknown => {
  if (type === 'model-fell-back' && (field === 'from' || field === 'to')) return modelRef
  if (field === 'filesChanged') return { count: 1, added: 2, removed: 3 }
  if (field === 'notice') return NOTICE
  if (field === 'memory') return { commandLimitBytes: 1, podBytes: 2 }
  if (field === 'checks') return { passed: 1, failed: 1, running: 0 }
  if (field === 'usage')
    return {
      inputTokens: 1,
      outputTokens: 2,
      breakdown: [{ label: 'System prompt', tokens: 1 }],
      providerId: 'p1',
      modelId: 'm1',
      costUsd: 1,
    }
  if (field === 'model') return modelRef
  if (field === 'worktree')
    return { path: SENTINEL, branch: SENTINEL, base: SENTINEL, adopted: true }
  if (field === 'failedChecks')
    return [
      {
        name: 'test',
        app: 'github-actions',
        url: 'https://example.test/check',
        checkRunId: '9',
        conclusion: 'failure',
        title: SENTINEL,
        summary: SENTINEL,
        annotations: [{ path: SENTINEL, line: 1, message: SENTINEL, title: SENTINEL }],
      },
    ]
  if (field === 'branches') return [{ name: SENTINEL, sha: 'a1', pushRemote: SENTINEL }]
  if (field === 'worktrees')
    return [{ path: SENTINEL, branch: SENTINEL, sha: 'a1', detached: false }]
  if (field === 'remotes') return [{ name: SENTINEL, url: SENTINEL }]
  if (field === 'paths' || field === 'checkouts' || field === 'warnings') return [SENTINEL]
  if (field === 'repos') return [{ repo: 'owner/repo', state: 'failed', reason: SENTINEL }]
  if (field === 'discards') return [{ fromSeq: 1, throughSeq: 2 }]
  if (field === 'notify') return { pending: ['input'], operatorTurn: true }
  if (field === 'code') return { checkpointRef: 'refs/a', backupRef: 'refs/b' }
  if (field === 'auto') return { percent: 10 }
  if (field === 'sender') return { session: 's1' }
  if (field === 'episode')
    return {
      kind: 'credential',
      key: { accountId: 'a1', providerId: 'p1', modelId: 'm1' },
      generation: 1,
    }
  if (field === 'waiting')
    return {
      episode: {
        kind: 'credential',
        key: { accountId: 'a1', providerId: 'p1', modelId: 'm1' },
        generation: 1,
      },
      cause: 'availability',
      providerId: 'p1',
      accountId: 'a1',
      modelId: 'm1',
      reason: null,
      resetAt: null,
      affectedThreadIds: ['t1'],
    }
  if (field === 'failedJobs' || field === 'discoveredTools' || field === 'leftServices')
    return ['x']
  if (field === 'events' || field === 'dimensions' || field === 'callIds') return ['x']
  return undefined
}

const valueOf = (type: string, field: string): unknown => {
  const nested = nestedOf(type, field)
  if (nested !== undefined) return nested
  if (type === 'context-loaded' && field === 'key') return SENTINEL
  if (type === 'branches-observed' && (field === 'head' || field === 'repo')) return SENTINEL
  if (type === 'directory-changed' && field === 'repo') return SENTINEL
  if (type === 'resource-loaded' && field === 'fingerprint') return SENTINEL
  if (field === 'url') return LINK_URL.has(type) ? 'https://example.test/link' : SENTINEL
  if (field === 'reason') return ENUM_REASON.has(type) ? 'retry' : SENTINEL
  if (CONTENT.has(field)) return SENTINEL
  return 'x'
}

const PAYLOADS: Readonly<Record<string, Record<string, unknown>>> = {
  'tool-called': { input: { command: SENTINEL } },
  'tool-result': {
    output: SENTINEL,
    modelText: SENTINEL,
    envelopeBody: SENTINEL,
    modelParts: [{ type: 'text', text: SENTINEL }],
    error: { message: SENTINEL },
  },
  'approval-answered': { editedInput: { command: SENTINEL } },
  'tool-parked': { request: { content: SENTINEL } },
  'turn-failed': { message: SENTINEL },
  'run-failed': { failure: { kind: 'crashed', message: SENTINEL } },
  'agent-ended': { failureCause: SENTINEL, failure: { kind: 'crashed', message: SENTINEL } },
  'input-posted': {
    text: SENTINEL,
    message: { text: SENTINEL },
    event: { type: 'user-said', text: SENTINEL },
  },
  'input-refused': { text: SENTINEL, message: { text: SENTINEL } },
  'input-consumed': { command: { name: 'go', argumentText: SENTINEL, text: SENTINEL } },
  'history-rewound': { draft: SENTINEL },
  'history-summarised': { summary: SENTINEL },
  'workspace-step': { command: SENTINEL, output: SENTINEL },
  'workspace-prepare-failed': { reason: SENTINEL },
  'background-shell-started': { command: SENTINEL, description: SENTINEL, cwd: SENTINEL },
  'background-shell-ended': { command: SENTINEL, output: SENTINEL },
  'background-shell-awaiting-input': { command: SENTINEL, output: SENTINEL },
  'background-shell-matched': { command: SENTINEL, pattern: SENTINEL, lines: SENTINEL },
  'background-shell-still-running': { command: SENTINEL, tail: SENTINEL },
  'service-started': { command: SENTINEL, description: SENTINEL },
  'service-ended': { command: SENTINEL, tail: SENTINEL },
  'mcp-task-ended': { text: SENTINEL },
  'pr-event': { body: SENTINEL, diffHunk: SENTINEL, reason: SENTINEL },
  'context-loaded': { content: SENTINEL },
  nudge: { text: SENTINEL },
  'tldr-written': { text: SENTINEL },
  rotated: { handoff: SENTINEL, instructions: SENTINEL },
  'rotation-pending': { instructions: SENTINEL },
  'permission-granted': { reason: SENTINEL },
  'pod-ran-out-of-memory': { command: SENTINEL },
  'subscription-created': { target: { url: SENTINEL } },
  'fact-recorded': { value: { text: SENTINEL } },
  'resource-loaded': { value: { text: SENTINEL } },
}

const bodyOf = (type: string): Record<string, unknown> => {
  const body: Record<string, unknown> = {}
  for (const field of allowedFieldsOf(type)) body[field] = valueOf(type, field)
  body.type = type
  if (type === 'context-loaded') body.slot = 'nested-instructions'
  if (type === 'assistant-said')
    body.parts = [
      { type: 'text', id: 'p1', state: 'done', text: SENTINEL, providerOptions: { a: SENTINEL } },
      { type: 'reasoning', text: SENTINEL },
    ]
  return { ...body, ...(PAYLOADS[type] ?? {}) }
}

const rowsOf = (row: RecordEvent): Record<string, unknown>[] =>
  applyEventPolicyToRows({ rows: [row], policy: STRICT }) as unknown as Record<string, unknown>[]

const agentOfRows = (rows: readonly RecordEvent[]): Agent =>
  ({
    snapshot: async () => ({ rows, status: { status: 'completed', pendingInputs: 0 } }),
  }) as unknown as Agent

describe('a strict policy keeps every deliberate payload in the VM', () => {
  for (const type of ALLOWED_TYPES) {
    test(`${type} leaves no sentinel through a post, a row or a projected part`, async () => {
      const row = rowOf(bodyOf(type))
      const exported = rowsOf(row)
      const live = applyEventPolicy(STRICT)(wrapped(row) as AgentEvent)
      const posted = await postedOf(row as RemoteEvent, STRICT)
      const restored = await restoreChat({
        agent: agentOfRows(exported as unknown as RecordEvent[]),
      })
      const messages = await uiMessagesOf(exported as unknown as RecordEvent[])
      for (const value of [posted, exported, live, restored, messages])
        expect(JSON.stringify(value)).not.toContain(SENTINEL)
      if (exported.length === 0) return
      expect(exported[0]).toMatchObject({ type, id: 'e1', seq: 1 })
    })
  }

  test('names, ids, counts, status and a PR link remain', async () => {
    const called = rowsOf(
      rowOf({ type: 'tool-called', callId: 'c1', name: 'bash', ordinal: 0, input: SENTINEL }),
    )
    expect(called[0]).toMatchObject({ name: 'bash', callId: 'c1', policy: { input: 'withheld' } })

    const pr = rowsOf(
      rowOf({
        type: 'pr-event',
        repo: 'owner/repo',
        prNumber: 1,
        kind: 'verdict',
        url: 'https://github.com/owner/repo/pull/1',
        checks: { passed: 2, failed: 1, running: 0 },
        failedChecks: [{ name: 'test', conclusion: 'failure', summary: SENTINEL }],
      }),
    )
    expect(JSON.stringify(pr)).not.toContain(SENTINEL)
    expect(pr[0]).toMatchObject({
      repo: 'owner/repo',
      prNumber: 1,
      url: 'https://github.com/owner/repo/pull/1',
      checks: { passed: 2, failed: 1, running: 0 },
      failedChecks: [{ name: 'test', conclusion: 'failure' }],
    })
  })

  test('an assistant text part keeps its id and state with empty text', () => {
    const said = rowsOf(
      rowOf({
        type: 'assistant-said',
        parts: [{ type: 'text', id: 'p1', state: 'done', text: SENTINEL }],
      }),
    )
    expect(said[0]).toMatchObject({
      parts: [{ type: 'text', id: 'p1', state: 'done', text: '' }],
      policy: { text: 'withheld' },
    })
  })

  test('a scripted agent posts no tool input, output or failure text', async () => {
    const bodies: string[] = []
    const agent = agentOf({ seen: [] })
    const sink = httpEventSink({
      url: 'http://app.test/events',
      streamId: 't1',
      policy: STRICT,
      fetch: recorderFetch(bodies),
      retries: 0,
    })
    const pump = pumpOf({ agent, sink })
    await agent.send('go').catch(() => undefined)
    await pump
    await sink.close()
    const posted = bodies.join('')
    expect(posted).not.toContain(PHI)
    expect(posted).not.toContain('SENTINEL_PHI_123')
    expect(posted).toContain('"name":"read"')
  })
})
