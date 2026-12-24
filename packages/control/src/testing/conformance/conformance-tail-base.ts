import { beforeEach, describe, expect, it } from 'bun:test'
import {
  ETurnCause,
  ETurnEndedBy,
  ETurnOutcome,
  isRetained,
  retainedOf,
  toCallId,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'

import type { ControlStorePort } from '../../port'
import { readTailBaseIn } from '../../tail-base'
import type { ConformanceParams } from './conformance'
import {
  appendBodies,
  makeHarness,
  said,
  seedGranted,
  SESSION,
  THREAD,
  type Harness,
} from './support'

const TOOL = 'read'

const called = (callId: string, input: unknown = { path: 'a' }): RecordEventBody => ({
  type: 'tool-called',
  callId: toCallId(callId),
  name: TOOL,
  input,
  ordinal: 0,
})

const dispatched = (callId: string): RecordEventBody => ({
  type: 'tool-dispatched',
  callId: toCallId(callId),
  name: TOOL,
})

const answered = (callId: string): RecordEventBody => ({
  type: 'tool-result',
  callId: toCallId(callId),
  name: TOOL,
  output: 'x'.repeat(2_000),
})

const denied = (callId: string): RecordEventBody => ({
  type: 'tool-denied',
  callId: toCallId(callId),
  name: TOOL,
  reason: 'no',
})

const started = (turnId: string): RecordEventBody => ({
  type: 'turn-started',
  turnId,
  cause: ETurnCause.Input,
})

const ended = (turnId: string, outcome: ETurnOutcome): RecordEventBody => ({
  type: 'turn-ended',
  turnId,
  outcome,
  by: ETurnEndedBy.Agent,
})

const finishedCall = (callId: string): RecordEventBody[] => [
  called(callId),
  dispatched(callId),
  answered(callId),
]

const readBase = async (args: { store: ControlStorePort; tailFrom: number }) => {
  const readTypes: string[] = []
  const base = await args.store.transact((tx) => {
    const watched = new Proxy(tx, {
      get: (target, key) => {
        if (key !== 'readEvents') return Reflect.get(target, key)
        return async (params: Parameters<typeof tx.readEvents>[0]) => {
          const rows = await target.readEvents(params)
          readTypes.push(...rows.map((row) => row.type))
          return rows
        }
      },
    })
    return readTailBaseIn({
      tx: watched,
      sessionId: SESSION,
      threadId: THREAD,
      tailFrom: args.tailFrom,
    })
  })
  return { base, readTypes }
}

const expectedOf = (args: { events: readonly RecordEvent[]; tailFrom: number }): RecordEvent[] =>
  retainedOf({
    events: args.events.filter(
      (event) =>
        event.seq < args.tailFrom && (isRetained(event.type) || event.type === 'user-said'),
    ),
    before: args.tailFrom,
  })

export function describeControlPlaneTailBase(
  params: Pick<ConformanceParams, 'name' | 'makeStore' | 'reset'>,
): void {
  describe(`ControlPlane tail base (${params.name})`, () => {
    let harness: Harness
    let epoch: number

    beforeEach(async () => {
      await params.reset()
      harness = makeHarness(params.makeStore())
      epoch = await seedGranted(harness)
    })

    it('keeps open calls without reading the calls that finished', async () => {
      const { events } = await appendBodies({
        harness,
        epoch,
        bodies: [
          started('turn-1'),
          ...finishedCall('done-1'),
          called('refused'),
          denied('refused'),
          called('nested', { callId: 'done-1' }),
          called('quo"ted'),
          called('late'),
          dispatched('late'),
          ...finishedCall('done-2'),
          ended('turn-1', ETurnOutcome.Completed),
          said('tail'),
          answered('late'),
        ],
      })
      const tailFrom = events.length - 1

      const { base, readTypes } = await readBase({ store: params.makeStore(), tailFrom })

      expect(base?.durable).toEqual(expectedOf({ events, tailFrom }))
      expect(base?.durable.map((event) => event.type)).toEqual([
        'turn-started',
        'tool-called',
        'tool-called',
        'tool-called',
        'tool-dispatched',
        'turn-ended',
      ])
      expect(readTypes).not.toContain('tool-result')
      expect(readTypes).not.toContain('tool-denied')
    })

    it.each([ETurnOutcome.Stopped, ETurnOutcome.Interrupted])(
      'keeps every call of the last turn when it was %s',
      async (outcome) => {
        const { events } = await appendBodies({
          harness,
          epoch,
          bodies: [
            started('turn-1'),
            ...finishedCall('old'),
            ended('turn-1', ETurnOutcome.Completed),
            started('turn-2'),
            ...finishedCall('recent'),
            called('cut'),
            ended('turn-2', outcome),
            said('tail'),
          ],
        })
        const tailFrom = events.length

        const { base, readTypes } = await readBase({ store: params.makeStore(), tailFrom })

        expect(base?.durable).toEqual(expectedOf({ events, tailFrom }))
        expect(base?.durable.filter((event) => event.type === 'tool-result')).toHaveLength(1)
        expect(readTypes.filter((type) => type === 'tool-result')).toHaveLength(1)
      },
    )
  })
}
