import { describe, expect, it } from 'bun:test'

import { ESessionStatus as CoreStatus } from '@dltech/atlas-core'

import { partitionSessions } from '../session-groups'
import { entriesOf, hoursAgo, projects, summaryOf } from './session-summary-fixtures'

describe('session unread', () => {
  it('marks a session unread until its read cursor reaches the last assistant seq', () => {
    const partition = partitionSessions({
      projects,
      sessions: [
        summaryOf({ sessionId: 'unread', lastAssistantSeq: 6, readSeq: 5 }),
        summaryOf({ sessionId: 'read', lastAssistantSeq: 6, readSeq: 6 }),
        summaryOf({
          sessionId: 'working',
          lastAssistantSeq: 6,
          status: { state: CoreStatus.Thinking },
        }),
      ],
    })
    const entries = entriesOf(partition)
    expect(entries.find((entry) => entry.id === 'unread')?.unread).toBe(true)
    expect(entries.find((entry) => entry.id === 'read')?.unread).toBe(false)
    expect(entries.find((entry) => entry.id === 'working')?.unread).toBe(false)
  })

  it('counts unread sessions per project, waiting children under their root, archived left out', () => {
    const partition = partitionSessions({
      projects,
      sessions: [
        summaryOf({ sessionId: 'root', lastAssistantSeq: 2, readSeq: 2 }),
        summaryOf({
          sessionId: 'child',
          projectId: 'neo',
          spawnedBy: 'root',
          lastAssistantSeq: 3,
          readSeq: 1,
          status: { state: CoreStatus.WaitingForOperator },
        }),
        summaryOf({
          sessionId: 'busy-mate',
          spawnedBy: 'root',
          lastAssistantSeq: 3,
          readSeq: 1,
        }),
        summaryOf({ sessionId: 'loud', projectId: 'neo', lastAssistantSeq: 3, readSeq: 1 }),
        summaryOf({
          sessionId: 'shelved',
          projectId: 'neo',
          lastAssistantSeq: 3,
          readSeq: 1,
          archivedAt: hoursAgo(1),
        }),
        summaryOf({ sessionId: 'quiet', projectId: 'rcp', lastAssistantSeq: 3, readSeq: 3 }),
      ],
    })
    const unreadOf = (name: string) => partition.groups.find((group) => group.name === name)?.unread
    expect(unreadOf('atlas')).toBe(1)
    expect(unreadOf('comp-neo')).toBe(1)
    expect(unreadOf('RCP')).toBe(0)
  })

  it('leaves out an archived unread teammate nested under an active root', () => {
    const partition = partitionSessions({
      projects,
      sessions: [
        summaryOf({ sessionId: 'root', lastAssistantSeq: 2, readSeq: 2 }),
        summaryOf({
          sessionId: 'done-mate',
          spawnedBy: 'root',
          nested: true,
          lastAssistantSeq: 3,
          readSeq: 1,
          archivedAt: hoursAgo(1),
          status: { state: CoreStatus.WaitingForOperator },
        }),
      ],
    })
    expect(partition.groups.find((group) => group.name === 'atlas')?.unread).toBe(0)
  })
})
