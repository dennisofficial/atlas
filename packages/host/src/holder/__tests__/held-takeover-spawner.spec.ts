import { describe, expect, it } from 'bun:test'

import { ControlPlane } from '@dltech/atlas-control'
import { InMemoryControlStore } from '@dltech/atlas-control/testing'
import { toThreadId, type PromptSpawner } from '@dltech/atlas-core'

import type { HeldSessionDeps } from '../held-session-deps'
import { TakeOver } from '../held-takeover'
import type { SessionRuntime } from '../ports'
import { FakeClock } from './rig-fakes'

const THREAD_ID = toThreadId('t-child')

const gate = (): { opened: Promise<void>; open: () => void } => {
  let open = (): void => {}
  const opened = new Promise<void>((resolve) => {
    open = resolve
  })
  return { opened, open }
}

const rig = async () => {
  const clock = new FakeClock()
  const store = new InMemoryControlStore({ clock: () => new Date(clock.now()).toISOString() })
  const plane = new ControlPlane({ store })
  await plane.createSession({
    sessionId: 's-parent',
    title: 'Parent',
    userId: 'user-1',
    projectId: 'project-1',
    mainThreadId: toThreadId('t-parent'),
  })
  await plane.spawnPeer({
    spawnerSessionId: 's-parent',
    sessionId: 's-child',
    mainThreadId: THREAD_ID,
    title: 'Child',
  })
  return { clock, plane }
}

const takeOverOf = (params: {
  clock: FakeClock
  plane: ControlPlane
  runtimeFor: HeldSessionDeps['runtimeFor']
}): TakeOver =>
  new TakeOver(
    {
      sessionId: 's-child',
      podSessionId: 's-child',
      plane: params.plane,
      timers: params.clock,
      appendRetryMs: 0,
      drainCapMs: 0,
      runtimeFor: params.runtimeFor,
    } as unknown as HeldSessionDeps,
    0,
  )

const openOf = (takeOver: TakeOver) =>
  takeOver.open({
    threadId: THREAD_ID,
    epoch: 1,
    signal: new AbortController().signal,
    onLeaseLost: () => {},
    onRuntime: () => {},
  })

const runtime = {
  remoteCalls: { releaseResize: () => {} },
  daemonTools: new Set<string>(),
} as unknown as SessionRuntime

describe('take-over spawner read', () => {
  it('starts the runtime before the spawner read has settled and hands it the spawner', async () => {
    const { clock, plane } = await rig()
    const settled = gate()
    const readSession = plane.readSession.bind(plane)
    plane.readSession = async (args) => {
      await settled.opened
      return readSession(args)
    }
    let started = false
    let spawner: Promise<PromptSpawner | undefined> | undefined
    const takeOver = takeOverOf({
      clock,
      plane,
      runtimeFor: async (args) => {
        started = true
        spawner = args.spawner
        return runtime
      },
    })

    const opening = openOf(takeOver)
    await Bun.sleep(5)
    expect(started).toBe(true)
    settled.open()
    await opening

    expect(await spawner).toEqual({ sessionId: 's-parent', title: 'Parent' })
  })

  it('leaves a failed spawner read to the runtime that awaits it', async () => {
    const { clock, plane } = await rig()
    plane.readSession = async () => {
      throw new Error('read failed')
    }
    const takeOver = takeOverOf({
      clock,
      plane,
      runtimeFor: async (args) => {
        await args.spawner
        return runtime
      },
    })

    await expect(openOf(takeOver)).rejects.toThrow('read failed')
  })

  it('leaves no unhandled rejection when the runtime fails before awaiting a failed spawner read', async () => {
    const { clock, plane } = await rig()
    plane.readSession = async () => {
      throw new Error('read failed')
    }
    const takeOver = takeOverOf({
      clock,
      plane,
      runtimeFor: async () => {
        throw new Error('config failed')
      },
    })

    await expect(openOf(takeOver)).rejects.toThrow('config failed')
  })
})
