import { describe, expect, it } from 'bun:test'
import { CallInterruptedError } from '@dltech/atlas-core'

import { FilesReadyGate } from '../files-ready-gate'
import type { PrepareResult } from '../../holder/ports'
import { POD_WAIT_INTERRUPTED } from '../workspace-gate'
import { pluginCallOf } from '../../holder/plugin-call'
import { ECallStatus, type CallOp, type CallResult } from '@dltech/atlas-protocol'

const EXEC: CallOp = { op: 'exec', argv: ['/bin/sh', '-c', 'echo hi'] }

const attemptOf = (): { promise: Promise<PrepareResult>; settle(result: PrepareResult): void } => {
  const { promise, resolve } = Promise.withResolvers<PrepareResult>()
  return { promise, settle: resolve }
}

const settled = async (work: Promise<unknown>): Promise<string> => {
  let state = 'pending'
  void work.then(() => {
    state = 'settled'
  })
  for (let ticks = 0; ticks < 20; ticks += 1) await Bun.sleep(1)
  return state
}

describe('the files-ready gate', () => {
  it('opens once the files are mounted, while the attempt is still running', async () => {
    const gate = new FilesReadyGate()
    const attempt = attemptOf()
    gate.arm(attempt.promise)

    const waiting = gate.wait()
    expect(await settled(waiting)).toBe('pending')

    gate.markFilesReady()
    expect(await waiting).toEqual({ state: 'prepared' })
  })

  it('opens when the attempt settles prepared without mounting files', async () => {
    const gate = new FilesReadyGate()
    const attempt = attemptOf()
    gate.arm(attempt.promise)
    const waiting = gate.wait()

    attempt.settle({ ok: true, reused: true })
    expect(await waiting).toEqual({ state: 'prepared' })
  })

  it('reports the attempt failure when it settled before the files were mounted', async () => {
    const gate = new FilesReadyGate()
    const attempt = attemptOf()
    gate.arm(attempt.promise)
    const waiting = gate.wait()

    attempt.settle({ ok: false, reason: 'the clone failed' })
    expect(await waiting).toEqual({
      state: 'failed',
      message: 'the workspace failed to prepare: the clone failed',
    })
  })

  it('reports a rejected attempt as a failure', async () => {
    const gate = new FilesReadyGate()
    gate.arm(Promise.reject(new Error('the daemon never answered')))
    expect(await gate.wait()).toEqual({
      state: 'failed',
      message: 'the workspace failed to prepare: the daemon never answered',
    })
  })

  it('stringifies a rejection that is not an Error', async () => {
    const gate = new FilesReadyGate()
    gate.arm(Promise.reject({ message: 'the daemon never answered' }))
    expect(await gate.wait()).toEqual({
      state: 'failed',
      message: 'the workspace failed to prepare: [object Object]',
    })
  })

  it('stays open after the files were mounted even when the attempt fails later', async () => {
    const gate = new FilesReadyGate()
    const attempt = attemptOf()
    gate.arm(attempt.promise)
    gate.markFilesReady()
    expect(await gate.wait()).toEqual({ state: 'prepared' })

    attempt.settle({ ok: false, reason: 'the toolchain install failed' })
    expect(await gate.wait()).toEqual({ state: 'prepared' })
  })

  it('is open before it is armed', async () => {
    const gate = new FilesReadyGate()
    expect(await gate.wait()).toEqual({ state: 'prepared' })
  })

  it('closes again on a re-armed attempt and keeps the mounting of the earlier one', async () => {
    const gate = new FilesReadyGate()
    const first = attemptOf()
    gate.arm(first.promise)
    gate.markFilesReady()
    expect(await gate.wait()).toEqual({ state: 'prepared' })

    const second = attemptOf()
    gate.arm(second.promise)
    const waiting = gate.wait()
    expect(await settled(waiting)).toBe('pending')

    second.settle({ ok: true })
    expect(await waiting).toEqual({ state: 'prepared' })
  })

  it('aborts a caller that gives up while it waits', async () => {
    const gate = new FilesReadyGate()
    gate.arm(attemptOf().promise)
    const controller = new AbortController()
    const waiting = gate.wait(controller.signal)

    controller.abort()
    expect(await waiting).toEqual({ state: 'aborted' })
  })

  it('refuses a plugin call until the files are ready and then runs it', async () => {
    const gate = new FilesReadyGate()
    const attempt = attemptOf()
    gate.arm(attempt.promise)
    const invocations: CallOp[] = []
    const call = pluginCallOf({
      gate,
      invoke: async (args): Promise<CallResult> => {
        invocations.push(args.op)
        return {
          status: ECallStatus.Ok,
          op: 'exec',
          value: { outcome: 'exited', exitCode: 0, signal: null, outputBytes: 0 },
        } as CallResult
      },
    })

    const running = call(EXEC)
    expect(await settled(running)).toBe('pending')
    expect(invocations).toHaveLength(0)

    gate.markFilesReady()
    expect((await running).status).toBe(ECallStatus.Ok)
    expect(invocations).toHaveLength(1)
  })

  it('interrupts a plugin call whose caller aborts before the files are ready', async () => {
    const gate = new FilesReadyGate()
    gate.arm(attemptOf().promise)
    const call = pluginCallOf({
      gate,
      invoke: async (): Promise<CallResult> => {
        throw new Error('the pod is not ready')
      },
    })
    const controller = new AbortController()
    const running = call(EXEC, { signal: controller.signal })

    controller.abort()
    await expect(running).rejects.toBeInstanceOf(CallInterruptedError)
    await expect(running).rejects.toThrow(POD_WAIT_INTERRUPTED)
  })
})
