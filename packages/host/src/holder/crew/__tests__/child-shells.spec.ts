import { describe, expect, it } from 'bun:test'

import { EKilledBy } from '@dltech/atlas-core'
import { ECallFailure, ECallStatus, EShellRunStatus, type CallResult } from '@dltech/atlas-protocol'

import { killShells, type ShellInvoke, type ShellToKill } from '../child-shells'

const shellOf = (shellId: string): ShellToKill => ({ shellId, command: `run ${shellId}` })

const infoOf = (shellId: string, status: EShellRunStatus) => ({
  shellId,
  command: `run ${shellId}`,
  pid: 1,
  status,
  startedAt: '2026-12-05T00:00:00.000Z',
  exitCode: null,
  signal: null,
  totalBytes: 0,
})

const failed = (op: string): CallResult => ({
  status: ECallStatus.Failed,
  op,
  error: { code: ECallFailure.Internal, message: 'the link is down' },
})

const invokeOf = (answers: {
  kill: (shellId: string) => CallResult | Error
  list: () => CallResult | Error
}): ShellInvoke => {
  return async (call) => {
    const answer = call.op.op === 'shells.kill' ? answers.kill(call.op.shellId) : answers.list()
    if (answer instanceof Error) throw answer
    return answer
  }
}

const killedIdsOf = (kills: Awaited<ReturnType<typeof killShells>>): string[] =>
  kills.endings.map((ending) => (ending.type === 'background-shell-ended' ? ending.shellId : ''))

describe('killing the shells of a sub-agent that ends', () => {
  it('records an ending for each shell the pod confirmed it killed', async () => {
    const kills = await killShells({
      invoke: invokeOf({
        kill: (shellId) => ({
          status: ECallStatus.Ok,
          op: 'shells.kill',
          value: infoOf(shellId, EShellRunStatus.Killed),
        }),
        list: () => new Error('not asked'),
      }),
      shells: [shellOf('a'), shellOf('b')],
      killedBy: EKilledBy.Model,
      log: undefined,
    })

    expect(killedIdsOf(kills)).toEqual(['a', 'b'])
    expect(kills.endings[0]).toMatchObject({ status: 'killed', killedBy: EKilledBy.Model })
    expect(kills.left).toEqual([])
  })

  it('records no ending for a shell the pod still lists as running after a failed kill', async () => {
    const kills = await killShells({
      invoke: invokeOf({
        kill: () => failed('shells.kill'),
        list: () => ({
          status: ECallStatus.Ok,
          op: 'shells.list',
          value: [infoOf('a', EShellRunStatus.Running)],
        }),
      }),
      shells: [shellOf('a'), shellOf('b')],
      killedBy: EKilledBy.Model,
      log: undefined,
    })

    expect(killedIdsOf(kills)).toEqual(['b'])
    expect(kills.left.map((shell) => shell.shellId)).toEqual(['a'])
  })

  it('records no ending for any shell when the pod cannot answer at all', async () => {
    const kills = await killShells({
      invoke: invokeOf({
        kill: () => new Error('timed out'),
        list: () => new Error('timed out'),
      }),
      shells: [shellOf('a')],
      killedBy: EKilledBy.SessionEnd,
      log: undefined,
    })

    expect(kills.endings).toEqual([])
    expect(kills.left.map((shell) => shell.shellId)).toEqual(['a'])
  })

  it('records the ending of a shell the pod lists as already ended', async () => {
    const kills = await killShells({
      invoke: invokeOf({
        kill: () => failed('shells.kill'),
        list: () => ({
          status: ECallStatus.Ok,
          op: 'shells.list',
          value: [infoOf('a', EShellRunStatus.Exited)],
        }),
      }),
      shells: [shellOf('a')],
      killedBy: EKilledBy.Model,
      log: undefined,
    })

    expect(killedIdsOf(kills)).toEqual(['a'])
    expect(kills.left).toEqual([])
  })
})
