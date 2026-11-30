import { describe, expect, it } from 'bun:test'
import { ControlPlane } from '@dltech/atlas-control'
import { InMemoryControlStore } from '@dltech/atlas-control/testing'
import {
  EAgentStart,
  EAgentStatus,
  chainEvents,
  chainHash,
  encodeHostState,
  foldHostState,
  initialHostState,
  toRunId,
  toThreadId,
  type LogHead,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { fakeEventCache } from '../../__tests__/fake-event-cache'
import { DEFAULT_FOLD_VERSION } from '../../record/record-cache'
import type { SessionRecord } from '../../record/record-adapter'
import { openChildren } from '../open-children'

const SESSION = 'session-1'
const PARENT = toThreadId('thread-parent')
const CHILD = toThreadId('thread-child')
const AT = '2026-01-01T00:00:00.000Z'
const HISTORY = 30

const turn = (count: number): RecordEventBody[] =>
  Array.from({ length: count }, (_, index) =>
    index % 2 === 0
      ? { type: 'user-said', text: `ask ${index}` }
      : { type: 'assistant-said', parts: [{ type: 'text', text: `reply ${index}` }] },
  )

const parentLog = (): RecordEvent[] =>
  chainEvents({
    threadId: PARENT,
    runId: toRunId('run-parent'),
    epoch: 1,
    at: AT,
    bodies: [
      {
        type: 'agent-spawned',
        agentId: CHILD,
        agentType: 'builder',
        intent: 'build it',
        mode: EAgentStart.Fresh,
      },
      {
        type: 'agent-ended',
        agentId: CHILD,
        agentType: 'builder',
        intent: 'build it',
        status: EAgentStatus.Finished,
        prose: 'done',
        turns: 1,
        toolCalls: 0,
      },
    ],
  })

const rig = async () => {
  const plane = new ControlPlane({ store: new InMemoryControlStore({ clock: () => AT }) })
  await plane.createSession({
    sessionId: SESSION,
    userId: 'user-1',
    projectId: 'project-1',
    mainThreadId: PARENT,
  })
  const { epoch } = await plane.grant({ sessionId: SESSION, hostId: 1 })
  await plane.createThread({ threadId: CHILD, sessionId: SESSION })
  const append = async (bodies: RecordEventBody[]): Promise<RecordEvent[]> => {
    const from: LogHead = await plane.head({ threadId: CHILD })
    const events = chainEvents({
      threadId: CHILD,
      runId: toRunId('run-child'),
      epoch,
      at: AT,
      bodies,
      from,
    })
    const outcome = await plane.append({ threadId: CHILD, epoch, events })
    if (!outcome.ok) throw new Error('append refused')
    return events
  }
  const events = await append(turn(HISTORY))
  let reads = 0
  const readEvents = plane.readEvents.bind(plane)
  plane.readEvents = (params) => {
    if (params.threadId === CHILD) reads += 1
    return readEvents(params)
  }
  const writeRow = async (pendingInputs: number): Promise<void> => {
    const state = foldHostState({ state: { ...initialHostState, threadId: CHILD }, events })
    const encoded = encodeHostState(state)
    if ('oversize' in encoded) throw new Error('oversize')
    const last = events[events.length - 1] as RecordEvent
    await plane.writeCheckpoint({
      threadId: CHILD,
      atSeq: last.seq,
      headHash: chainHash(last),
      foldVersion: DEFAULT_FOLD_VERSION,
      digest: encoded.digest,
      state: encoded.json,
      stateBytes: encoded.bytes,
      eventsFolded: state.eventsFolded,
      pendingInputs,
      owesEnding: false,
      epoch,
    })
  }
  const record = {
    eventCache: () => fakeEventCache({ events: parentLog, threadId: PARENT }),
  } as unknown as SessionRecord
  const open = () => openChildren({ record, plane, sessionId: SESSION, threadId: PARENT })
  return { plane, append, writeRow, open, reads: () => reads }
}

describe('open children over the summary of a finished child', () => {
  it('drops a settled child with a fresh row and nothing waiting, reading no child log', async () => {
    const { writeRow, open, reads } = await rig()
    await writeRow(0)

    expect(await open()).toEqual([])
    expect(reads()).toBe(0)
  })

  it('keeps a settled child whose fresh row counts pending inputs, reading no child log', async () => {
    const { writeRow, open, reads } = await rig()
    await writeRow(2)

    expect((await open()).map((child) => child.agentId)).toEqual([CHILD])
    expect(reads()).toBe(0)
  })

  it('keeps a settled child that has a queued inbox row', async () => {
    const { plane, writeRow, open, reads } = await rig()
    await writeRow(0)
    await plane.post({
      sessionId: SESSION,
      kind: 'user',
      payload: '{"text":"more","via":"operator"}',
      threadId: CHILD,
    })

    expect((await open()).map((child) => child.agentId)).toEqual([CHILD])
    expect(reads()).toBe(0)
  })

  it('reads the child log when its row is stale', async () => {
    const { append, writeRow, open, reads } = await rig()
    await writeRow(0)
    await append(turn(2))

    expect(await open()).toEqual([])
    expect(reads()).toBeGreaterThan(0)
  })

  it('reads the child log when it has no row', async () => {
    const { open, reads } = await rig()

    expect(await open()).toEqual([])
    expect(reads()).toBeGreaterThan(0)
  })
})
