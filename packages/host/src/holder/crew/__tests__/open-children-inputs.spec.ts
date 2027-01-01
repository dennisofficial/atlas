import { describe, expect, it } from 'bun:test'
import { ControlPlane } from '@dltech/atlas-control'
import { InMemoryControlStore } from '@dltech/atlas-control/testing'
import {
  EAgentStart,
  EAgentStatus,
  ECompactionAnchor,
  EInputKind,
  chainEvents,
  toRunId,
  toThreadId,
  type RecordEventBody,
  type ThreadId,
} from '@dltech/atlas-core'

import { fakeEventCache } from '../../__tests__/fake-event-cache'
import type { SessionRecord } from '../../record/record-adapter'
import { inputCountsOf, rememberInputCounts, type InputCount } from '../child-inputs'
import { openChildren } from '../open-children'

const SESSION = 'session-1'
const PARENT = toThreadId('thread-parent')
const QUIET = toThreadId('brn_quiet')
const ASKED = toThreadId('brn_asked')
const AT = '2027-01-01T00:00:00.000Z'

const lifeOf = (agentId: ThreadId): RecordEventBody[] => [
  {
    type: 'agent-spawned',
    agentId,
    agentType: 'builder',
    intent: 'build it',
    mode: EAgentStart.Fresh,
  },
  {
    type: 'agent-ended',
    agentId,
    agentType: 'builder',
    intent: 'build it',
    status: EAgentStatus.Finished,
    prose: 'done',
    turns: 1,
    toolCalls: 0,
  },
]

const parentLog = () =>
  chainEvents({
    threadId: PARENT,
    runId: toRunId('run-parent'),
    epoch: 1,
    at: AT,
    bodies: [...lifeOf(QUIET), ...lifeOf(ASKED)],
  })

const taken: RecordEventBody = { type: 'user-said', text: 'build it', inboxId: 1 }

const waiting: RecordEventBody = {
  type: 'input-posted',
  inboxId: 2,
  kind: EInputKind.Message,
  postedAt: AT,
  text: 'one more thing',
}

const rig = async () => {
  const plane = new ControlPlane({ store: new InMemoryControlStore({ clock: () => AT }) })
  await plane.createSession({
    sessionId: SESSION,
    userId: 'user-1',
    projectId: 'project-1',
    mainThreadId: PARENT,
  })
  const { epoch } = await plane.grant({ sessionId: SESSION, hostId: 1 })
  const append = async (threadId: ThreadId, bodies: RecordEventBody[]): Promise<void> => {
    const from = await plane.head({ threadId })
    const events = chainEvents({
      threadId,
      runId: toRunId('run-child'),
      epoch,
      at: AT,
      bodies,
      from,
    })
    const outcome = await plane.append({ threadId, epoch, events })
    if (!outcome.ok) throw new Error('append refused')
  }
  for (const threadId of [QUIET, ASKED]) await plane.createThread({ threadId, sessionId: SESSION })
  await append(QUIET, [taken])
  await append(ASKED, [taken, waiting])
  const reads: string[] = []
  const readEvents = plane.readEvents.bind(plane)
  plane.readEvents = (params) => {
    reads.push(params.threadId)
    return readEvents(params)
  }
  const takeOver = async (foldVersion: string): Promise<{ open: ThreadId[]; read: string[] }> => {
    reads.length = 0
    const cache = fakeEventCache({ events: parentLog, threadId: PARENT })
    const record = {
      eventCache: () => ({
        hostState: () => cache.hostState(),
        foldVersion: () => foldVersion,
      }),
    } as unknown as SessionRecord
    const counted: InputCount[] = []
    const children = await openChildren({
      record,
      plane,
      sessionId: SESSION,
      threadId: PARENT,
      onCounted: (count) => counted.push(count),
    })
    await rememberInputCounts({ plane, epoch, counts: counted })
    return { open: children.map((child) => child.agentId), read: [...new Set(reads)].sort() }
  }
  return { plane, append, takeOver }
}

describe('finished sub-agents without a checkpoint of the current fold', () => {
  it('keep a message that a summary hid before they took it, as their host state does', async () => {
    const { plane, append, takeOver } = await rig()
    await append(QUIET, [
      { ...waiting, inboxId: 3 },
      {
        type: 'history-summarised',
        fromSeq: 1,
        throughSeq: 2,
        anchor: ECompactionAnchor.Prefix,
        summary: 'the build',
      },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'done' }] },
    ])
    const { events } = await plane.readEvents({
      threadId: QUIET,
      afterSeq: 0,
      limit: 100,
      visible: false,
    })
    const cache = fakeEventCache({ events: () => events, threadId: QUIET })
    const [atEnd] = inputCountsOf({ threadId: QUIET, cache })

    expect((await takeOver('fold-a')).open).toEqual([QUIET, ASKED])
    const [summary] = await plane.readThreadSummaries({ threadIds: [QUIET], foldVersion: 'fold-a' })
    expect(atEnd?.pendingInputs).toBe(1)
    expect(summary?.inputs?.pendingInputs).toBe(1)
  })

  it('have their logs read once, and not again after the fold version changes', async () => {
    const { takeOver } = await rig()

    expect(await takeOver('fold-a')).toEqual({ open: [ASKED], read: [ASKED, QUIET] })
    expect(await takeOver('fold-a')).toEqual({ open: [ASKED], read: [] })
    expect(await takeOver('fold-b')).toEqual({ open: [ASKED], read: [] })
  })

  it('have their logs read again once something was added after the count', async () => {
    const { append, takeOver } = await rig()
    await takeOver('fold-a')
    await append(QUIET, [{ ...waiting, inboxId: 3 }])

    expect(await takeOver('fold-a')).toEqual({ open: [QUIET, ASKED], read: [QUIET] })
  })

  it('still answer when a count cannot be stored', async () => {
    const { plane, takeOver } = await rig()
    plane.writeCheckpoint = () => Promise.reject(new Error('database gone'))

    expect((await takeOver('fold-a')).open).toEqual([ASKED])
    expect((await takeOver('fold-a')).read).toEqual([ASKED, QUIET])
  })
})
