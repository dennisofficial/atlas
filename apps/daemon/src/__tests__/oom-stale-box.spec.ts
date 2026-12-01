import { describe, expect, it } from 'bun:test'

import { EExecOutcome, type DaemonFrame, type OomListResult } from '@dltech/atlas-protocol'
import type { DaemonSession } from '@dltech/atlas-protocol/testing'

import { stageStaleBoxes } from './box-rig'
import { oomTarget, openSession } from './oom-rig'

const outputOf = (args: { session: DaemonSession; key: string }): string =>
  args.session
    .frames()
    .filter((frame) => frame.kind === 'output' && frame.key === args.key)
    .map((frame) => (frame.kind === 'output' ? Buffer.from(frame.bytes, 'base64').toString() : ''))
    .join('')

const resultOf = async (args: { session: DaemonSession; key: string }): Promise<DaemonFrame> =>
  args.session.until((frame) => frame.kind === 'result' && frame.key === args.key, {
    timeoutMs: 20_000,
  })

describe('an exec whose pid had a stale workload box', () => {
  it('is not reported out of memory and records no incident', async () => {
    const handle = await oomTarget.start()
    try {
      const session = await openSession(handle)
      session.send({
        kind: 'run',
        key: 'probe',
        epoch: 1,
        op: { op: 'exec', argv: ['/bin/sh', '-c', 'echo "$ATLAS_WORKLOAD_CGROUP $$"'] },
      })
      await resultOf({ session, key: 'probe' })
      const [workGroup, pid] = outputOf({ session, key: 'probe' }).trim().split(' ')
      if (workGroup === undefined || pid === undefined) throw new Error('probe printed nothing')
      stageStaleBoxes({
        workGroup,
        afterPid: Number(pid),
        kills: 5,
        occupied: false,
      })

      session.send({
        kind: 'run',
        key: 'reused',
        epoch: 1,
        op: { op: 'exec', argv: ['/bin/sh', '-c', 'echo hello'] },
      })
      const frame = await resultOf({ session, key: 'reused' })
      if (frame.kind !== 'result' || frame.result.status !== 'ok' || frame.result.op !== 'exec') {
        throw new Error(`unexpected ${JSON.stringify(frame)}`)
      }
      expect(frame.result.value.outcome).toBe(EExecOutcome.Exited)
      expect(frame.result.value.memory).toBeUndefined()
      expect(
        session
          .frames()
          .some((candidate) => candidate.kind === 'event' && candidate.event.type === 'pod.oom'),
      ).toBe(false)

      session.send({ kind: 'run', key: 'oom-list', epoch: 1, op: { op: 'oom.list' } })
      const listed = await resultOf({ session, key: 'oom-list' })
      if (listed.kind !== 'result' || listed.result.status !== 'ok') throw new Error('no list')
      expect((listed.result.value as OomListResult).incidents).toHaveLength(0)
    } finally {
      await handle.stop()
    }
  }, 30_000)
})
