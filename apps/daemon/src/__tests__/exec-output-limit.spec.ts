import { describe, expect, it } from 'bun:test'

import { EExecOutcome, type DaemonFrame } from '@dltech/atlas-protocol'
import type { DaemonSession } from '@dltech/atlas-protocol/testing'

import { execResult } from './exec-background-rig'
import { oomTarget, openSession } from './oom-rig'

const LIMIT_BYTES = 1024
const FLOOD_COMMAND = 'yes atlas-atlas-atlas'

const start = async (args: {
  session: DaemonSession
  key: string
  command: string
  timeoutMs?: number | undefined
  outputLimitBytes?: number | undefined
}): Promise<void> => {
  args.session.send({
    kind: 'run',
    key: args.key,
    epoch: 1,
    op: {
      op: 'exec',
      argv: ['/bin/sh', '-c', args.command],
      outputLimitBytes: args.outputLimitBytes ?? LIMIT_BYTES,
      ...(args.timeoutMs === undefined ? {} : { timeoutMs: args.timeoutMs }),
    },
  })
}

const deliveredOf = (args: { session: DaemonSession; key: string; fromIndex: number }): number => {
  let total = 0
  const frames = args.session.frames().slice(args.fromIndex)
  for (const frame of frames) {
    if (frame.kind === 'output' && frame.key === args.key) {
      total += Buffer.from(frame.bytes, 'base64').length
    }
  }
  return total
}

const resultFrameOf = async (args: { session: DaemonSession; key: string }): Promise<DaemonFrame> =>
  args.session.until((candidate) => candidate.kind === 'result' && candidate.key === args.key, {
    timeoutMs: 30_000,
    label: `the result of ${args.key}`,
  })

describe('an exec bounded by outputLimitBytes', () => {
  it('delivers the limit, no more, and kills the command that floods it', async () => {
    const handle = await oomTarget.start()
    try {
      const session = await openSession(handle)
      await start({ session, key: 'exec-flood', command: FLOOD_COMMAND })
      const exec = await execResult({ session, key: 'exec-flood' })

      expect(exec.outputBytes).toBe(LIMIT_BYTES)
      expect(deliveredOf({ session, key: 'exec-flood', fromIndex: 0 })).toBe(LIMIT_BYTES)
      expect(exec.exitCode).toBeNull()
      expect(exec.outcome).toBe(EExecOutcome.Cancelled)
    } finally {
      await handle.stop()
    }
  }, 60_000)

  it('stops at the exact combined limit without waiting for another byte', async () => {
    const handle = await oomTarget.start()
    try {
      const session = await openSession(handle)
      await start({
        session,
        key: 'exec-exact',
        command: 'printf ab; printf cd >&2; sleep 30',
        timeoutMs: 1_000,
        outputLimitBytes: 4,
      })
      const exec = await execResult({ session, key: 'exec-exact' })
      expect(exec.outputBytes).toBe(4)
      expect(exec.outcome).toBe(EExecOutcome.Cancelled)
    } finally {
      await handle.stop()
    }
  }, 30_000)

  it('answers a replay from the bounded record', async () => {
    const handle = await oomTarget.start()
    try {
      const session = await openSession(handle)
      await start({ session, key: 'exec-replay', command: FLOOD_COMMAND })
      await execResult({ session, key: 'exec-replay' })

      const replay = await openSession(handle)
      replay.send({
        kind: 'run',
        key: 'exec-replay',
        epoch: 1,
        fromOffset: 0,
        op: { op: 'exec', argv: ['/bin/sh', '-c', FLOOD_COMMAND], outputLimitBytes: LIMIT_BYTES },
      })
      const frame = await resultFrameOf({ session: replay, key: 'exec-replay' })
      if (frame.kind !== 'result' || frame.result.status !== 'ok' || frame.result.op !== 'exec') {
        throw new Error(`unexpected ${JSON.stringify(frame)}`)
      }

      expect(frame.result.value.outputBytes).toBe(LIMIT_BYTES)
      expect(deliveredOf({ session: replay, key: 'exec-replay', fromIndex: 0 })).toBe(LIMIT_BYTES)
    } finally {
      await handle.stop()
    }
  }, 60_000)

  it('still reports a timeout under a limit the command never reaches', async () => {
    const handle = await oomTarget.start()
    try {
      const session = await openSession(handle)
      await start({ session, key: 'exec-slow', command: 'echo start; sleep 30', timeoutMs: 200 })
      const exec = await execResult({ session, key: 'exec-slow' })

      expect(exec.outcome).toBe(EExecOutcome.TimedOut)
    } finally {
      await handle.stop()
    }
  }, 60_000)
})
