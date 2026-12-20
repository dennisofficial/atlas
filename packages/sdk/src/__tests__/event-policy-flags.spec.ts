import { describe, expect, test } from 'bun:test'

import type { AgentEvent } from '../events'
import { applyEventPolicy, applyEventPolicyToRows } from '../event-policy'
import { PHI, postedOf, rowOf, wrapped } from './event-policy-fixture'
import type { RemoteEvent } from '../remote/types'

const rowsOf = (body: object, policy: Parameters<typeof applyEventPolicyToRows>[0]['policy']) =>
  applyEventPolicyToRows({ rows: [rowOf(body)], policy })

describe('includeAssistantText governs assistant prose', () => {
  test('a text part empties and the event is marked when it is false', () => {
    const [said] = rowsOf(
      { type: 'assistant-said', parts: [{ type: 'text', text: PHI }] },
      { includeAssistantText: false },
    )
    expect(said).toMatchObject({
      parts: [{ type: 'text', text: '' }],
      policy: { text: 'withheld' },
    })
  })

  test('a text delta empties and the chunk is marked', () => {
    const event = {
      type: 'chunk',
      key: { runId: 'r1', step: 1, attempt: 0 },
      chunk: { type: 'text-delta', id: 't1', text: PHI },
    } as unknown as AgentEvent
    const [outward] = applyEventPolicy({ includeAssistantText: false })(event)
    expect(outward).toMatchObject({
      chunk: { type: 'text-delta', id: 't1', text: '' },
      policy: { text: 'withheld' },
    })
  })

  test('a sub-agent intent and an approval reason are removed', () => {
    const spawned = rowsOf(
      { type: 'agent-spawned', agentId: 'a1', agentType: 'worker', intent: PHI, mode: 'fresh' },
      { includeAssistantText: false },
    )
    expect(JSON.stringify(spawned)).not.toContain(PHI)
    expect(spawned[0]).toMatchObject({ policy: { text: 'withheld' } })

    const requested = rowsOf(
      { type: 'approval-requested', callId: 'c1', reason: PHI },
      { includeAssistantText: false },
    )
    expect(JSON.stringify(requested)).not.toContain(PHI)
  })

  test('the default keeps the text', () => {
    const [said] = rowsOf({ type: 'assistant-said', parts: [{ type: 'text', text: 'hello' }] }, {})
    expect(said).toMatchObject({ parts: [{ type: 'text', text: 'hello' }] })
  })
})

describe('includePaths governs paths, branch names and service URLs', () => {
  test('a path and a branch name are removed when it is false', () => {
    const [entered] = rowsOf(
      { type: 'worktree-entered', path: PHI, branch: PHI, base: PHI, adopted: false },
      { includePaths: false },
    )
    expect(JSON.stringify(entered)).not.toContain(PHI)
    expect(entered).toMatchObject({ type: 'worktree-entered', adopted: false })
  })

  test('a service URL and cwd are removed while a PR link stays', async () => {
    const started = await postedOf(
      wrapped(
        rowOf({ type: 'service-started', serviceId: 's1', url: PHI, cwd: PHI }),
      ) as RemoteEvent,
      { includePaths: false },
    )
    expect(started).not.toContain(PHI)
    expect(started).toContain('"serviceId":"s1"')

    const pr = await postedOf(
      wrapped(
        rowOf({
          type: 'pr-event',
          repo: 'owner/repo',
          prNumber: 1,
          kind: 'state',
          url: 'https://github.com/owner/repo/pull/1',
          headSha: PHI,
        }),
      ) as RemoteEvent,
      { includePaths: false },
    )
    expect(pr).toContain('"url":"https://github.com/owner/repo/pull/1"')
    expect(pr).toContain('"headSha"')
  })

  test('the default keeps them', () => {
    const [started] = rowsOf({ type: 'service-started', serviceId: 's1', url: 'http://x.test' }, {})
    expect(started).toMatchObject({ url: 'http://x.test' })
  })
})
