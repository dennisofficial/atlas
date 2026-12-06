import { ESandboxWakeOutcome, ESandboxWakeStage } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { EWakeWait, WAKE_VISIBLE_AFTER_MS } from '../held-wake'
import { ELastWake } from '../ports'
import { flush, setup } from './held-wake-rig'

describe('awaitSandboxWake, first boot and pod up', () => {
  it('records no wake row while a session that never prepared boots for the first time', async () => {
    const rig = setup({ waking: true, preparedBefore: false })
    const waiting = rig.wait()
    await flush()
    rig.clock.advance(WAKE_VISIBLE_AFTER_MS + 30_000)
    await flush()
    expect(rig.appended).toEqual([])
    rig.finishWake(ELastWake.Ok)
    rig.settle({ ok: true })
    expect(await waiting).toEqual({ state: EWakeWait.Ready })
    expect(rig.appended).toEqual([])
  })

  it('still records a failed first boot, with its report', async () => {
    const rig = setup({ waking: true, preparedBefore: false })
    const waiting = rig.wait()
    await flush()
    rig.finishWake(ELastWake.Failed)
    rig.settle({ ok: false, reason: 'no capacity' })
    expect((await waiting).state).toBe(EWakeWait.Failed)
    expect(rig.appended.map((draft) => draft.type)).toEqual([
      'sandbox-wake-started',
      'sandbox-wake-ended',
    ])
  })

  it('ends the wake row when the pod is up, and still holds the turn for the prepare', async () => {
    const rig = setup({ waking: true })
    let result: unknown
    const waiting = rig.wait().then((value) => {
      result = value
    })
    await flush()
    rig.clock.advance(WAKE_VISIBLE_AFTER_MS)
    await flush()
    rig.clock.advance(5_000)
    rig.finishWake(ELastWake.Ok)
    rig.gate.markPodUp()
    await flush()
    expect(rig.appended[1]).toEqual({
      type: 'sandbox-wake-ended',
      wakeId: 'wake-7',
      outcome: ESandboxWakeOutcome.Ready,
      durationMs: WAKE_VISIBLE_AFTER_MS + 5_000,
    })
    expect(result).toBeUndefined()

    rig.clock.advance(40_000)
    rig.settle({ ok: true })
    await waiting
    expect(result).toEqual({ state: EWakeWait.Ready })
    expect(rig.appended).toHaveLength(2)
  })

  it('records no wake row for a pod that is up before the wake is worth showing', async () => {
    const rig = setup({ waking: true })
    const waiting = rig.wait()
    await flush()
    rig.finishWake(ELastWake.Ok)
    rig.gate.markPodUp()
    await flush()
    rig.clock.advance(WAKE_VISIBLE_AFTER_MS + 30_000)
    await flush()
    expect(rig.appended).toEqual([])
    rig.settle({ ok: true })
    expect(await waiting).toEqual({ state: EWakeWait.Ready })
    expect(rig.appended).toEqual([])
  })

  it('records a setup failure as its own row after the pod woke', async () => {
    const rig = setup({ waking: true })
    const waiting = rig.wait()
    await flush()
    rig.clock.advance(WAKE_VISIBLE_AFTER_MS)
    await flush()
    rig.finishWake(ELastWake.Ok)
    rig.gate.markPodUp()
    await flush()
    rig.settle({ ok: false, reason: 'git clone failed' })
    expect((await waiting).state).toBe(EWakeWait.Failed)
    expect(rig.appended.map((draft) => draft.type)).toEqual([
      'sandbox-wake-started',
      'sandbox-wake-ended',
      'sandbox-wake-started',
      'sandbox-wake-ended',
    ])
    expect(rig.appended[1]).toMatchObject({ wakeId: 'wake-7', outcome: ESandboxWakeOutcome.Ready })
    expect(rig.appended[2]).toMatchObject({ wakeId: 'wake-8' })
    expect(rig.appended[3]).toMatchObject({
      wakeId: 'wake-8',
      outcome: ESandboxWakeOutcome.Failed,
      stage: ESandboxWakeStage.Setup,
    })
  })

  it('writes the start and the failed end of a setup row in one append', async () => {
    const batches: string[][] = []
    const rig = setup({ waking: true })
    const append = rig.appended.push.bind(rig.appended)
    rig.appended.push = (...drafts) => {
      batches.push(drafts.map((draft) => draft.type))
      return append(...drafts)
    }
    const waiting = rig.wait()
    await flush()
    rig.clock.advance(WAKE_VISIBLE_AFTER_MS)
    await flush()
    rig.gate.markPodUp()
    await flush()
    rig.settle({ ok: false, reason: 'git clone failed' })
    await waiting
    expect(batches.at(-1)).toEqual(['sandbox-wake-started', 'sandbox-wake-ended'])
  })
})
