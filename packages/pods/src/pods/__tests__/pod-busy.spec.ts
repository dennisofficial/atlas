import { describe, expect, it } from 'bun:test'

import {
  chainEvents,
  ESetupPhase,
  EWorkspaceStep,
  EWorkspaceStepState,
  EPodRebootHold,
  podRebootSafeOf,
  ETurnCause,
  toCallId,
  toRunId,
  toThreadId,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { ControlPlane } from '@dltech/atlas-control'
import { InMemoryControlStore } from '@dltech/atlas-control/testing'

import { readPodRebootFacts, readPodResizeBusy, readPodStopBusy } from '../pod-busy'

const NOW = '2026-11-03T12:00:00.000Z'

const setup = () => {
  const store = new InMemoryControlStore({ clock: () => NOW })
  store.markHostPresent(9001)
  return { plane: new ControlPlane({ store }) }
}

const appendIn = async (args: {
  plane: ReturnType<typeof setup>['plane']
  sessionId: string
  threadId: string
  bodies: readonly RecordEventBody[]
}): Promise<void> => {
  const granted = await args.plane.grant({ sessionId: args.sessionId, hostId: 9000 })
  const appended = await args.plane.append({
    threadId: args.threadId,
    epoch: granted.epoch,
    events: chainEvents({
      threadId: toThreadId(args.threadId),
      runId: toRunId('run-0'),
      epoch: granted.epoch,
      at: NOW,
      bodies: args.bodies,
    }),
  })
  if (!appended.ok) throw new Error('the events never landed')
  await args.plane.revoke({ sessionId: args.sessionId, wantsHolder: false })
}

const setupStarted: readonly RecordEventBody[] = [
  {
    type: 'workspace-step',
    step: EWorkspaceStep.Setup,
    state: EWorkspaceStepState.Started,
    command: 'bun install',
  },
  {
    type: 'sandbox-setup-reported',
    text: 'the project setup script started in the background',
    failed: false,
    phase: ESetupPhase.Started,
  },
]

describe('pod busy facts of a session running its setup script', () => {
  it('reads the background setup script as busy while the session is idle', async () => {
    const { plane } = setup()
    await plane.createSession({
      sessionId: 's-1',
      userId: 'user-a',
      projectId: 'proj-a',
      mainThreadId: 't-1',
    })
    const session = { sessionId: 's-1', mainThreadId: 't-1' }
    await appendIn({
      plane,
      sessionId: 's-1',
      threadId: 't-1',
      bodies: [{ type: 'workspace-prepared' }, ...setupStarted],
    })
    expect(await readPodStopBusy({ plane, session })).toEqual({
      busy: true,
      running: ['Setup script'],
    })
    const facts = await readPodRebootFacts({ plane, session })
    expect(facts?.setupRunning).toBe(true)
    expect(facts === undefined ? [] : podRebootSafeOf(facts).holds).toEqual([EPodRebootHold.Setup])
  })

  it('lets go once the setup script reports that it ended', async () => {
    const { plane } = setup()
    await plane.createSession({
      sessionId: 's-1',
      userId: 'user-a',
      projectId: 'proj-a',
      mainThreadId: 't-1',
    })
    const session = { sessionId: 's-1', mainThreadId: 't-1' }
    await appendIn({
      plane,
      sessionId: 's-1',
      threadId: 't-1',
      bodies: [
        { type: 'workspace-prepared' },
        ...setupStarted,
        {
          type: 'sandbox-setup-reported',
          text: 'the project setup script finished after 40s',
          failed: false,
          phase: ESetupPhase.Finished,
        },
      ],
    })
    expect(await readPodStopBusy({ plane, session })).toEqual({ busy: false, running: [] })
    const facts = await readPodRebootFacts({ plane, session })
    expect(facts?.setupRunning).toBe(false)
  })
})

describe('pod busy facts a resize reads', () => {
  const turnBodies: readonly RecordEventBody[] = [
    { type: 'workspace-prepared' },
    { type: 'user-said', text: 'hi' },
    { type: 'turn-started', turnId: 'turn-1', cause: ETurnCause.Input },
  ]

  const seeded = async (bodies: readonly RecordEventBody[]) => {
    const { plane } = setup()
    await plane.createSession({
      sessionId: 's-1',
      userId: 'user-a',
      projectId: 'proj-a',
      mainThreadId: 't-1',
    })
    await appendIn({ plane, sessionId: 's-1', threadId: 't-1', bodies })
    return { plane, session: { sessionId: 's-1', mainThreadId: 't-1' } }
  }

  it('lets a resize run under a turn that runs no tool', async () => {
    const { plane, session } = await seeded(turnBodies)
    expect((await readPodStopBusy({ plane, session })).running).toEqual(['Agent turn'])
    expect(await readPodResizeBusy({ plane, session })).toEqual({ busy: false, running: [] })
  })

  const toolRunning = (name: string): readonly RecordEventBody[] => [
    ...turnBodies,
    { type: 'tool-called', callId: toCallId('call-1'), name, input: {}, ordinal: 0 },
    { type: 'tool-dispatched', callId: toCallId('call-1'), name },
  ]

  it('holds a resize while a bash command runs in the foreground', async () => {
    const { plane, session } = await seeded(toolRunning('bash'))
    expect(await readPodResizeBusy({ plane, session })).toEqual({
      busy: true,
      running: ['Bash command'],
    })
  })

  it('lets a resize run under a tool call that is not bash', async () => {
    const { plane, session } = await seeded(toolRunning('edit'))
    expect(await readPodResizeBusy({ plane, session })).toEqual({ busy: false, running: [] })
  })
})
