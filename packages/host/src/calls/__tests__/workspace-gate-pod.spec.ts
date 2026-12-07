import { describe, expect, it } from 'bun:test'

import type { PrepareResult } from '../../holder/ports'
import { EPodWait, WorkspaceGate } from '../workspace-gate'

const pending = (): {
  promise: Promise<PrepareResult>
  resolve(result: PrepareResult): void
} => {
  const { promise, resolve } = Promise.withResolvers<PrepareResult>()
  return { promise, resolve }
}

describe('WorkspaceGate.waitForPod', () => {
  it('answers up once the attempt reaches the pod, before the prepare ends', async () => {
    const gate = new WorkspaceGate()
    const attempt = pending()
    gate.arm(attempt.promise)
    const waiting = gate.waitForPod()
    gate.markPodUp()
    expect(await waiting).toBe(EPodWait.Up)
    expect(gate.settled).toBe('pending')
  })

  it('answers settled when the attempt ends without reaching the pod', async () => {
    const gate = new WorkspaceGate()
    const attempt = pending()
    gate.arm(attempt.promise)
    const waiting = gate.waitForPod()
    attempt.resolve({ ok: false, reason: 'no capacity' })
    expect(await waiting).toBe(EPodWait.Settled)
  })

  it('forgets the pod of the attempt before a re-arm', async () => {
    const gate = new WorkspaceGate()
    gate.arm(pending().promise)
    gate.markPodUp()
    const retried = pending()
    gate.arm(retried.promise)
    let state: EPodWait | undefined
    void gate.waitForPod().then((value) => {
      state = value
    })
    await Promise.resolve()
    await Promise.resolve()
    expect(state).toBeUndefined()
    gate.markPodUp()
    for (let turn = 0; turn < 5; turn += 1) await Promise.resolve()
    expect(state).toBe(EPodWait.Up)
  })

  it('answers aborted when the waiter stops', async () => {
    const gate = new WorkspaceGate()
    gate.arm(pending().promise)
    const stop = new AbortController()
    const waiting = gate.waitForPod(stop.signal)
    stop.abort()
    expect(await waiting).toBe(EPodWait.Aborted)
  })
})
