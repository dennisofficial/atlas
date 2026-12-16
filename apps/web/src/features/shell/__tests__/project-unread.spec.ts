import { describe, expect, it } from 'bun:test'

import { ESessionStatus } from '@dltech/atlas-core'
import type { SessionSummary } from '@dltech/atlas-protocol'

import { unreadByProjectOf } from '../project-unread'
import { mergeSessions } from '../session-rows'
import type { ProjectThreads } from '../thread-partition'
import { agoIso, projectOf } from './fixtures'

const summaryOf = (args: {
  id: string
  projectId: string | null
  unread: boolean
  spawnedBy?: string
  waiting?: boolean
}): SessionSummary => ({
  sessionId: args.id,
  projectId: args.projectId,
  title: args.id,
  naming: false,
  mainThreadId: `thr-${args.id}`,
  model: { ref: 'anthropic/claude-opus-5-5', effort: 'high', fast: false },
  createdAt: agoIso(5),
  updatedAt: agoIso(2),
  archivedAt: null,
  status: {
    state: args.waiting === true ? ESessionStatus.WaitingForOperator : ESessionStatus.Idle,
  },
  lastAssistantSeq: 4,
  readSeq: args.unread ? 2 : 4,
  ...(args.spawnedBy === undefined ? {} : { spawnedBy: args.spawnedBy }),
})

const groupOf = (args: {
  projectId: string | null
  summaries: SessionSummary[]
}): ProjectThreads => {
  const entries = [
    { project: args.projectId === null ? null : projectOf(args.projectId), sessions: [] },
  ]
  const [group] = mergeSessions({ entries, sessions: args.summaries })
  if (group === undefined) throw new Error('mergeSessions returned no group')
  return group
}

describe('unreadByProjectOf', () => {
  it('counts unread sessions per project, and a teammate only while it waits', () => {
    const counts = unreadByProjectOf({
      groups: [
        groupOf({
          projectId: 'p1',
          summaries: [
            summaryOf({ id: 'root', projectId: 'p1', unread: true }),
            summaryOf({ id: 'child', projectId: 'p1', unread: true, spawnedBy: 'root' }),
            summaryOf({
              id: 'asks',
              projectId: 'p1',
              unread: true,
              spawnedBy: 'root',
              waiting: true,
            }),
            summaryOf({ id: 'read', projectId: 'p1', unread: false }),
          ],
        }),
        groupOf({
          projectId: null,
          summaries: [summaryOf({ id: 'loose', projectId: null, unread: true })],
        }),
      ],
      activeThreadId: null,
    })
    expect(Object.fromEntries(counts)).toEqual({ p1: 2, null: 1 })
  })

  it('skips the session that is open now', () => {
    const counts = unreadByProjectOf({
      groups: [
        groupOf({
          projectId: 'p1',
          summaries: [summaryOf({ id: 'root', projectId: 'p1', unread: true })],
        }),
      ],
      activeThreadId: 'root',
    })
    expect(counts.get('p1')).toBeUndefined()
  })
})
