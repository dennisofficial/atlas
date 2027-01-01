import { describe, expect, it } from 'bun:test'

import { EKilledBy, EShellEndCause, EShellStatus } from '@dltech/atlas-core'

import { EShellRunStatus } from '@dltech/atlas-protocol'

import { shellsPod } from '..'
import { rig, seedShell } from './support'

const daemonReady = async (args: {
  harness: ReturnType<typeof rig>
  restart: boolean
}): Promise<void> => {
  shellsPod.onDaemonReady?.({
    ctx: args.harness.ctx,
    hello: { bootId: 'boot-2', restart: args.restart },
  })
  await new Promise((resolve) => setTimeout(resolve, 10))
}

const relinked = async (harness: ReturnType<typeof rig>): Promise<void> => {
  shellsPod.onDaemonRelinked?.({ ctx: harness.ctx })
  await new Promise((resolve) => setTimeout(resolve, 10))
}

describe('reconciling open shells when the daemon link comes back under the same host', () => {
  it('records one ending for a shell the restarted daemon does not know', async () => {
    const harness = rig()
    const shellId = await seedShell({ harness, command: 'sleep 30' })
    harness.shells.delete(shellId)
    await daemonReady({ harness, restart: true })
    expect(harness.notices).toEqual([
      {
        event: {
          type: 'background-shell-ended',
          shellId,
          command: 'sleep 30',
          status: EShellStatus.Killed,
          killedBy: EKilledBy.Unrecorded,
          cause: EShellEndCause.PodRestarted,
          output: '',
          droppedCharacters: 0,
          remainingCharacters: 0,
        },
        key: `background-shell-ended:${shellId}`,
      },
    ])
  })

  it('says contact was lost, and not that the pod restarted, when only the link dropped', async () => {
    const harness = rig()
    const shellId = await seedShell({ harness, command: 'sleep 30' })
    harness.shells.delete(shellId)
    await relinked(harness)
    expect(harness.notices).toHaveLength(1)
    expect(harness.notices[0]?.event).toMatchObject({
      shellId,
      killedBy: EKilledBy.LostContact,
    })
    expect(harness.notices[0]?.event).not.toHaveProperty('cause')
  })

  it('records the real ending of a shell that finished while the link was down', async () => {
    const harness = rig()
    const shellId = await seedShell({ harness, command: 'bun test' })
    const shell = harness.shells.get(shellId)
    if (shell === undefined) throw new Error('no shell')
    shell.info = { ...shell.info, status: EShellRunStatus.Exited, exitCode: 3 }
    await relinked(harness)
    expect(harness.notices[0]?.event).toMatchObject({ status: EShellStatus.Exited, exitCode: 3 })
  })

  it('leaves a shell that still runs alone, and asks for no list without an open shell', async () => {
    const running = rig()
    await seedShell({ harness: running, command: 'sleep 30' })
    await relinked(running)
    expect(running.notices).toHaveLength(0)

    const idle = rig()
    await relinked(idle)
    expect(idle.calls).toHaveLength(0)
  })

  it('asks again at most once while a flapping link keeps coming back', async () => {
    const harness = rig()
    await seedShell({ harness, command: 'sleep 30' })
    for (let back = 0; back < 5; back += 1) {
      shellsPod.onDaemonRelinked?.({ ctx: harness.ctx })
    }
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(harness.calls.filter((op) => op.op === 'shells.list')).toHaveLength(2)
  })
})
