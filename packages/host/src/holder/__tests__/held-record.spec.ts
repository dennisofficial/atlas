import { describe, expect, it } from 'bun:test'

import {
  EAgentStatus,
  HELD_ENDING_RECORDED_KIND,
  heldEndingRecordedKeyOf,
  toRunId,
  toThreadId,
  type EventDraft,
  type InboxEntry,
  type RecordBody,
} from '@dltech/atlas-core'

import { recordHeldEndings } from '../held-record'
import { releaseDraftOf } from '../inbox-intake-glue'
import { EIntakeScope } from '../intake-scope'
import type { AppendBody, SessionRecord } from '../record/record-adapter'

const NOW = Date.parse('2026-12-15T09:00:00.000Z')
const THREAD = toThreadId('thread-parent')

const endedOf = (args: { agentId: string; held?: boolean }): EventDraft => ({
  type: 'agent-ended',
  agentId: toThreadId(args.agentId),
  agentType: 'general-purpose',
  intent: args.agentId,
  status: EAgentStatus.Finished,
  prose: 'done',
  turns: 1,
  toolCalls: 1,
  ...(args.held === undefined ? {} : { held: args.held }),
})

const entryOf = (args: { inboxId: number; event: EventDraft }): InboxEntry => ({
  sessionId: 'session-1',
  inboxId: args.inboxId,
  kind: 'event',
  payload: JSON.stringify({ event: args.event }),
  postedAt: new Date(NOW).toISOString(),
  consumedSeq: null,
  threadId: null,
  senderSessionId: null,
})

const recordOf = () => {
  const appends: AppendBody[][] = []
  const facts = new Set<string>()
  const record = {
    append: async ({ drafts }: { drafts: readonly AppendBody[] }) => {
      appends.push([...drafts])
      for (const draft of drafts) {
        if (draft.type === 'fact-recorded') facts.add(draft.key)
      }
    },
    eventCache: () => ({
      bookkeeping: () => ({ fact: (key: string) => ({ found: facts.has(key) }) }),
    }),
  } as unknown as SessionRecord
  return { record, appends }
}

const recordOnce = async (args: {
  entries: readonly InboxEntry[]
  ids: readonly number[]
  crewRunning?: number
}) => {
  const { record, appends } = recordOf()
  const recorded = await recordHeldEndings({
    entries: args.entries,
    ids: new Set(args.ids),
    record,
    threadId: THREAD,
    runId: () => toRunId('run-1'),
    release: releaseDraftOf({
      scope: EIntakeScope.Main,
      crewRunning: () => args.crewRunning ?? 1,
    }),
  })
  return { recorded, appends }
}

const factOf = (inboxId: number): RecordBody => ({
  type: 'fact-recorded',
  key: heldEndingRecordedKeyOf(inboxId),
  kind: HELD_ENDING_RECORDED_KIND,
})

describe('recording a held ending in the parent record', () => {
  it('appends the ending, consumes it and stamps the fact in one write', async () => {
    const { recorded, appends } = await recordOnce({
      entries: [entryOf({ inboxId: 3, event: endedOf({ agentId: 'child-a', held: true }) })],
      ids: [3],
    })

    expect(recorded).toBe(true)
    expect(appends).toHaveLength(1)
    const drafts = appends[0] ?? []
    expect(drafts.map((draft) => draft.type)).toEqual([
      'agent-ended',
      'input-consumed',
      'fact-recorded',
    ])
    expect(drafts[0]).toMatchObject({ agentId: 'child-a', held: true })
    expect(drafts[1]).toEqual({ type: 'input-consumed', inboxId: 3 })
    expect(drafts[2]).toEqual(factOf(3))
  })

  it('keeps the ending held while a sibling still runs', async () => {
    const { appends } = await recordOnce({
      entries: [entryOf({ inboxId: 3, event: endedOf({ agentId: 'child-a', held: true }) })],
      ids: [3],
      crewRunning: 1,
    })

    expect(appends[0]?.[0]).toMatchObject({ type: 'agent-ended', held: true })
  })

  it('drops the held stamp once no sibling runs', async () => {
    const { appends } = await recordOnce({
      entries: [entryOf({ inboxId: 3, event: endedOf({ agentId: 'child-a', held: true }) })],
      ids: [3],
      crewRunning: 0,
    })

    expect(appends[0]?.[0]).not.toMatchObject({ held: true })
  })

  it('leaves the ending a sibling posted unheld for its own turn', async () => {
    const { recorded, appends } = await recordOnce({
      entries: [entryOf({ inboxId: 4, event: endedOf({ agentId: 'child-b' }) })],
      ids: [3],
    })

    expect(recorded).toBe(false)
    expect(appends).toEqual([])
  })

  it('records the ending once, so a second pass writes nothing', async () => {
    const { record, appends } = recordOf()
    const ending = entryOf({ inboxId: 3, event: endedOf({ agentId: 'child-a', held: true }) })
    const args = {
      entries: [ending],
      ids: new Set([3]),
      record,
      threadId: THREAD,
      runId: () => toRunId('run-1'),
      release: releaseDraftOf({ scope: EIntakeScope.Main, crewRunning: () => 1 }),
    }

    expect(await recordHeldEndings(args)).toBe(true)
    expect(await recordHeldEndings(args)).toBe(false)

    expect(appends).toHaveLength(1)
  })
})
