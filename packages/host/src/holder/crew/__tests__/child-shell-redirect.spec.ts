import { describe, expect, it, spyOn } from 'bun:test'

import { EAgentStatus, EKilledBy } from '@dltech/atlas-core'
import type { ScriptedModelStep } from '@dltech/atlas-agent/testing'

import type { HolderRig } from '../../__tests__/holder-rig'
import { RecordCache } from '../../record/record-cache'
import {
  backgroundShellStep,
  CHILD_FINAL,
  CHILD_WAITING,
  eventsIn,
  ofType,
  parentEvents,
  said,
  settleFor,
  spawnStep,
  until,
  waitRigOf,
  type ProbeState,
} from './child-shell-wait-rig'

const REDIRECT = 'SHELL-WAIT drop the job and answer now'

const PARENT: readonly ScriptedModelStep[] = [
  spawnStep,
  { text: 'parent turn done' },
  { text: 'parent saw an ending' },
  { text: 'parent saw another ending' },
]

const CHILD: readonly ScriptedModelStep[] = [
  backgroundShellStep('bg'),
  { text: CHILD_WAITING },
  { text: CHILD_FINAL },
]

type Child = { rig: HolderRig; state: ProbeState; childId: string }

const spawnedChild = async (): Promise<Child> => {
  const state: ProbeState = { crew: undefined, agentId: undefined }
  const rig = await waitRigOf({ state, parent: PARENT, child: CHILD })
  await rig.post('spawn the waiter')
  await rig.wake()
  const spawned = await until({ rig, check: async () => state.agentId !== undefined })
  expect(spawned).toBe(true)
  return { rig, state, childId: state.agentId ?? '' }
}

const waitingChild = async (): Promise<Child> => {
  const child = await spawnedChild()
  const { rig, childId } = child
  const waits = async () => said(await eventsIn({ rig, threadId: childId }), CHILD_WAITING)
  expect(await until({ rig, check: waits })).toBe(true)
  await settleFor(rig)
  return child
}

const redirect = async ({ state, childId }: Child): Promise<void> => {
  await state.crew?.stop({ agentId: childId, by: EKilledBy.User })
  await state.crew?.say({ agentId: childId, text: REDIRECT, clientId: 'redirect-1' })
}

const expectRedirected = async ({ rig, state, childId }: Child): Promise<void> => {
  const answered = async () => said(await eventsIn({ rig, threadId: childId }), CHILD_FINAL)
  expect(await until({ rig, check: answered })).toBe(true)
  await settleFor(rig)
  const child = await eventsIn({ rig, threadId: childId })
  const redirects = ofType(child, 'user-said').filter((event) => event.text === REDIRECT)
  expect(redirects).toHaveLength(1)
  expect(state.crew?.list()).toMatchObject([{ status: EAgentStatus.Finished }])
  const endings = async () => ofType(await parentEvents(rig), 'agent-ended')
  const bothEnded = async () => {
    await rig.wake()
    return (await endings()).length === 2
  }
  expect(await until({ rig, check: bothEnded })).toBe(true)
  expect((await endings()).map((event) => event.status)).toEqual([
    EAgentStatus.Stopped,
    EAgentStatus.Finished,
  ])
}

describe('a message sent right after the stop of a sub-agent with a background shell', () => {
  it('starts it again when it was only waiting for the shell', async () => {
    const child = await waitingChild()

    await redirect(child)

    await expectRedirected(child)
  }, 20_000)

  it('starts it again when both arrive while its turn still checks for shells', async () => {
    const gate = Promise.withResolvers<void>()
    const checking = Promise.withResolvers<void>()
    const read = RecordCache.prototype.fullEvents
    let held = false
    const spy = spyOn(RecordCache.prototype, 'fullEvents').mockImplementation(async function (
      this: RecordCache,
    ) {
      const events = await read.call(this)
      if (held || !said(events, CHILD_WAITING)) return events
      held = true
      checking.resolve()
      await gate.promise
      return events
    })
    try {
      const child = await spawnedChild()
      expect(await until({ rig: child.rig, check: async () => held })).toBe(true)
      await checking.promise

      await redirect(child)
      gate.resolve()

      await expectRedirected(child)
    } finally {
      gate.resolve()
      spy.mockRestore()
    }
  }, 20_000)
})
