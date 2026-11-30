import { describe, expect, it } from 'bun:test'

import {
  EAgentStart,
  EAgentStatus,
  EInputKind,
  ETurnCause,
  PENDING_INPUT_TYPES,
  chainEvents,
  chainHash,
  toCallId,
  toRunId,
  toThreadId,
  type RecordEvent,
  type RecordEventBody,
  type ThreadId,
} from '@dltech/atlas-core'
import type { ControlPlane } from '@dltech/atlas-control'

import { fakeEventCache } from '../../__tests__/fake-event-cache'
import type { SessionRecord } from '../../record/record-adapter'
import { openChildren } from '../open-children'

const SESSION = 'session-1'
const PARENT = toThreadId('thread-parent')
const AT = '2026-11-30T00:00:00.000Z'
const DONE = toThreadId('brn_done')
const ASKED = toThreadId('brn_asked')
const EMPTY = toThreadId('brn_empty')
const STARTING = toThreadId('brn_starting')
const WORK_STEPS = 40

const eventsOf = (threadId: ThreadId, bodies: readonly RecordEventBody[]): RecordEvent[] =>
  chainEvents({ threadId, runId: toRunId('run-seed'), epoch: 1, at: AT, bodies })

const spawned = (agentId: ThreadId, callId?: string): RecordEventBody => ({
  type: 'agent-spawned',
  agentId,
  agentType: 'builder',
  intent: 'build it',
  mode: EAgentStart.Fresh,
  ...(callId === undefined ? {} : { callId: toCallId(callId) }),
})

const ended = (agentId: ThreadId): RecordEventBody => ({
  type: 'agent-ended',
  agentId,
  agentType: 'builder',
  intent: 'build it',
  status: EAgentStatus.Finished,
  prose: 'done',
  turns: 1,
  toolCalls: 1,
})

const work: RecordEventBody[] = Array.from({ length: WORK_STEPS }, () => ({
  type: 'turn-started',
  turnId: 'turn-1',
  cause: ETurnCause.Input,
}))

const posted = (inboxId: number): RecordEventBody => ({
  type: 'input-posted',
  inboxId,
  kind: EInputKind.Message,
  postedAt: AT,
  text: 'one more thing',
})

const LOGS = new Map<ThreadId, RecordEvent[]>([
  [DONE, eventsOf(DONE, [{ type: 'user-said', text: 'build it', inboxId: 1 }, ...work])],
  [
    ASKED,
    eventsOf(ASKED, [{ type: 'user-said', text: 'build it', inboxId: 1 }, ...work, posted(2)]),
  ],
  [EMPTY, []],
  [STARTING, eventsOf(STARTING, [{ type: 'user-said', text: 'build it', inboxId: 1 }, ...work])],
])

const PARENT_LOG = eventsOf(PARENT, [
  ...[DONE, ASKED, EMPTY].flatMap((agentId) => [spawned(agentId), ended(agentId)]),
  spawned(STARTING, 'call-starting'),
])

type Read = { threadId: ThreadId; limit: number; onlyTypes?: readonly string[] | undefined }

const readingPlane = () => {
  const reads: Read[] = []
  let served = 0
  const plane = {
    readEvents: async (args: Read & { afterSeq: number }) => {
      reads.push(args)
      const matching = (LOGS.get(args.threadId) ?? []).filter(
        (event) =>
          event.seq > args.afterSeq &&
          (args.onlyTypes === undefined || args.onlyTypes.includes(event.type)),
      )
      const page = matching.slice(0, args.limit)
      served += page.length
      const last = page[page.length - 1]
      return matching.length > page.length && last !== undefined
        ? { events: page, next: last.seq }
        : { events: page }
    },
    readInbox: async () => [],
    queuedThreadIds: async () => [],
    readThreadSummaries: async (args: { threadIds: readonly ThreadId[] }) =>
      args.threadIds.map((threadId) => {
        const log = LOGS.get(threadId) ?? []
        const head = log[log.length - 1]
        return {
          threadId,
          headSeq: head?.seq ?? 0,
          headHash: head === undefined ? '' : chainHash(head),
        }
      }),
  } as unknown as ControlPlane
  return { plane, reads, served: () => served }
}

const record = {
  eventCache: () => fakeEventCache({ events: () => PARENT_LOG, threadId: PARENT }),
} as unknown as SessionRecord

describe('a takeover that checks settled sub-agents for waiting input', () => {
  it('reads only the input events of a settled sub-agent, never its whole log', async () => {
    const { plane, reads, served } = readingPlane()

    await openChildren({ record, plane, sessionId: SESSION, threadId: PARENT })

    const wholeReads = reads.filter((read) => read.onlyTypes === undefined && read.limit > 1)
    expect(wholeReads).toEqual([])
    expect(reads.some((read) => read.onlyTypes?.join() === PENDING_INPUT_TYPES.join())).toBe(true)
    expect(served()).toBeLessThan(WORK_STEPS)
  })

  it('keeps the sub-agent whose log holds a message it never took and drops the others', async () => {
    const { plane } = readingPlane()

    const children = await openChildren({ record, plane, sessionId: SESSION, threadId: PARENT })

    expect(children.map((child) => child.agentId)).toEqual([ASKED, STARTING])
  })
})
