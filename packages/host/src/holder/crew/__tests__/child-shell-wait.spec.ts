import { describe, expect, it } from 'bun:test'

import { EAgentStatus, EKilledBy, ESessionStatus, EShellStatus } from '@dltech/atlas-core'
import type { ScriptedModelStep } from '@dltech/atlas-agent/testing'

import type { HolderRig } from '../../__tests__/holder-rig'
import {
  backgroundShellStep,
  CHILD_FINAL,
  CHILD_WAITING,
  drainPastCap,
  eventsIn,
  failKillsOnPod,
  freshDaemon,
  killOnDaemon,
  ofType,
  parentEvents,
  parentStatusOf,
  said,
  serviceStep,
  settleFor,
  spawnStep,
  until,
  waitRigOf,
  watchDaemonEndings,
  type ProbeState,
} from './child-shell-wait-rig'

const PARENT_DONE = 'SHELL-WAIT parent turn done'
const PARENT_SAW = 'SHELL-WAIT parent saw the answer'

const PARENT_SCRIPT: readonly ScriptedModelStep[] = [
  spawnStep,
  { text: PARENT_DONE },
  { text: PARENT_SAW },
]

const WAITING_CHILD: readonly ScriptedModelStep[] = [
  backgroundShellStep('bg'),
  { text: CHILD_WAITING },
  { text: CHILD_FINAL },
]

type Waiting = { rig: HolderRig; state: ProbeState; childId: string; shellId: string }

const childIdOf = (state: ProbeState): string => {
  if (state.agentId === undefined) throw new Error('the parent never spawned the child')
  return state.agentId
}

const startWaitingChild = async (): Promise<Waiting> => {
  const state: ProbeState = { crew: undefined, agentId: undefined }
  const rig = await waitRigOf({ state, parent: PARENT_SCRIPT, child: WAITING_CHILD })
  await rig.post('spawn the waiter')
  await rig.wake()
  const settled = await until({
    rig,
    check: async () =>
      state.agentId !== undefined &&
      said(await eventsIn({ rig, threadId: state.agentId }), CHILD_WAITING) &&
      said(await parentEvents(rig), PARENT_DONE),
  })
  expect(settled).toBe(true)
  const childId = childIdOf(state)
  await settleFor(rig)
  const started = ofType(await eventsIn({ rig, threadId: childId }), 'background-shell-started')
  expect(started).toHaveLength(1)
  return { rig, state, childId, shellId: started[0]?.shellId ?? '' }
}

const endingsOf = async (args: { rig: HolderRig; childId: string }) =>
  ofType(await parentEvents(args.rig), 'agent-ended').filter(
    (event) => event.agentId === args.childId,
  )

const childAnswers = async (args: { rig: HolderRig; childId: string }): Promise<number> =>
  ofType(await eventsIn({ rig: args.rig, threadId: args.childId }), 'assistant-said').length

const untilEnded = async (args: { rig: HolderRig; childId: string }): Promise<void> => {
  const ended = await until({
    rig: args.rig,
    check: async () => {
      await args.rig.wake()
      return (await endingsOf(args)).length > 0
    },
  })
  expect(ended).toBe(true)
  await settleFor(args.rig)
}

describe('a sub-agent whose turn ends while its background shell runs', () => {
  it('stays running with no ending, and its parent waits for it in the background', async () => {
    const { rig, state, childId } = await startWaitingChild()

    expect(await endingsOf({ rig, childId })).toEqual([])
    expect(state.crew?.list()).toMatchObject([{ agentId: childId, status: EAgentStatus.Running }])
    expect(parentStatusOf(await parentEvents(rig))).toBe(ESessionStatus.WaitingForBackground)
    expect(await childAnswers({ rig, childId })).toBe(1)
  }, 20_000)

  it('wakes once when the shell ends, then ends once with the answer of that turn', async () => {
    const { rig, childId, shellId } = await startWaitingChild()

    await killOnDaemon({ rig, shellId })
    await untilEnded({ rig, childId })
    await until({ rig, check: async () => said(await parentEvents(rig), PARENT_SAW) })

    expect(await endingsOf({ rig, childId })).toMatchObject([
      { status: EAgentStatus.Finished, prose: CHILD_FINAL },
    ])
    const child = await eventsIn({ rig, threadId: childId })
    expect(ofType(child, 'background-shell-ended')).toHaveLength(1)
    expect(await childAnswers({ rig, childId })).toBe(2)
    expect(parentStatusOf(await parentEvents(rig))).toBe(ESessionStatus.Idle)
    const [summary] = await rig.plane.readThreadSummaries({
      threadIds: [childId],
      foldVersion: 'the fold of a later release',
    })
    expect(summary?.inputs).toEqual({
      atSeq: summary?.headSeq ?? 0,
      headHash: summary?.headHash ?? '',
      pendingInputs: 0,
    })
  }, 20_000)

  it('kills its shell and records the ending before it reports a stop', async () => {
    const { rig, state, childId, shellId } = await startWaitingChild()
    const killedOnDaemon = watchDaemonEndings(rig)

    await state.crew?.stop({ agentId: childId })
    await untilEnded({ rig, childId })

    expect(killedOnDaemon.get(shellId)).toBe('killed')
    const child = await eventsIn({ rig, threadId: childId })
    expect(ofType(child, 'background-shell-ended')).toMatchObject([
      { shellId, status: EShellStatus.Killed, killedBy: EKilledBy.Model },
    ])
    expect(await endingsOf({ rig, childId })).toMatchObject([{ status: EAgentStatus.Stopped }])
    expect(await childAnswers({ rig, childId })).toBe(1)
  }, 20_000)

  it('keeps running after a stop whose kill failed, then ends once when the shell ends', async () => {
    const { rig, state, childId, shellId } = await startWaitingChild()
    const restore = failKillsOnPod(rig)

    await state.crew?.stop({ agentId: childId })
    await settleFor(rig)

    expect(await endingsOf({ rig, childId })).toEqual([])
    expect(state.crew?.list()).toMatchObject([{ agentId: childId, status: EAgentStatus.Running }])
    expect(ofType(await eventsIn({ rig, threadId: childId }), 'background-shell-ended')).toEqual([])
    expect(parentStatusOf(await parentEvents(rig))).toBe(ESessionStatus.WaitingForBackground)

    restore()
    await killOnDaemon({ rig, shellId })
    await untilEnded({ rig, childId })

    expect(await endingsOf({ rig, childId })).toMatchObject([{ status: EAgentStatus.Stopped }])
    expect(
      ofType(await eventsIn({ rig, threadId: childId }), 'background-shell-ended'),
    ).toHaveLength(1)
    expect(await childAnswers({ rig, childId })).toBe(1)
  }, 20_000)

  it('wakes once on the quiet ending when its sandbox restarts under the same holder', async () => {
    const { rig, childId } = await startWaitingChild()

    await rig.daemon.restart()
    await untilEnded({ rig, childId })

    expect(await endingsOf({ rig, childId })).toMatchObject([
      { status: EAgentStatus.Finished, prose: CHILD_FINAL },
    ])
    const child = await eventsIn({ rig, threadId: childId })
    expect(ofType(child, 'background-shell-ended')).toMatchObject([{ cause: 'sandbox-stopped' }])
    expect(await childAnswers({ rig, childId })).toBe(2)
  }, 20_000)

  it('ends at once when it only started a service', async () => {
    const state: ProbeState = { crew: undefined, agentId: undefined }
    const rig = await waitRigOf({
      state,
      parent: PARENT_SCRIPT,
      child: [serviceStep, { text: CHILD_FINAL }],
    })
    await rig.post('spawn the service starter')
    await rig.wake()
    await until({ rig, check: async () => state.agentId !== undefined })
    const childId = childIdOf(state)
    await untilEnded({ rig, childId })

    expect(await endingsOf({ rig, childId })).toMatchObject([
      { status: EAgentStatus.Finished, prose: CHILD_FINAL },
    ])
  }, 20_000)
})

describe('a waiting sub-agent adopted by the next holder', () => {
  it('keeps waiting, then wakes once on the shell ending the next holder sees', async () => {
    const { rig: a, state, childId, shellId } = await startWaitingChild()
    await drainPastCap(a)
    expect(await endingsOf({ rig: a, childId })).toEqual([])

    const b = await waitRigOf({
      state,
      parent: [{ text: PARENT_SAW }],
      child: [{ text: CHILD_FINAL }],
      takeOver: { from: a },
    })
    await b.wake()
    await settleFor(b)
    expect(await endingsOf({ rig: b, childId })).toEqual([])
    expect(await childAnswers({ rig: b, childId })).toBe(1)

    await killOnDaemon({ rig: b, shellId })
    await untilEnded({ rig: b, childId })

    expect(await endingsOf({ rig: b, childId })).toMatchObject([
      { status: EAgentStatus.Finished, prose: CHILD_FINAL },
    ])
    expect(await childAnswers({ rig: b, childId })).toBe(2)
  }, 30_000)

  it('wakes once on the quiet ending when the sandbox lost the shell', async () => {
    const { rig: a, state, childId } = await startWaitingChild()
    await drainPastCap(a)

    const b = await waitRigOf({
      state,
      parent: [{ text: PARENT_SAW }],
      child: [{ text: CHILD_FINAL }],
      takeOver: { from: a, daemon: await freshDaemon() },
    })
    await b.wake()
    await untilEnded({ rig: b, childId })

    expect(await endingsOf({ rig: b, childId })).toMatchObject([
      { status: EAgentStatus.Finished, prose: CHILD_FINAL },
    ])
    const child = await eventsIn({ rig: b, threadId: childId })
    expect(ofType(child, 'background-shell-ended')).toMatchObject([{ cause: 'sandbox-stopped' }])
    expect(await childAnswers({ rig: b, childId })).toBe(2)
  }, 30_000)
})
