import { describe, expect, it } from 'bun:test'

import { ESaveState, IDLE_STATUS, type IAutosaveStatus, runAutosave } from '../autosave-run'

const harness = () => {
  const seen: IAutosaveStatus[] = []
  const idles: (() => void)[] = []
  return {
    seen,
    idles,
    setStatus: (status: IAutosaveStatus) => seen.push(status),
    scheduleIdle: (callback: () => void) => idles.push(callback),
  }
}

describe('runAutosave', () => {
  it('moves through saving to saved and schedules the return to idle', async () => {
    const run = harness()
    const ok = await runAutosave({
      work: () => Promise.resolve(),
      setStatus: run.setStatus,
      scheduleIdle: run.scheduleIdle,
    })
    expect(ok).toBe(true)
    expect(run.seen.map((status) => status.state)).toEqual([ESaveState.Saving, ESaveState.Saved])
    run.idles[0]?.()
    expect(run.seen.at(-1)).toEqual(IDLE_STATUS)
  })

  it('reports the failure message and leaves no idle timer', async () => {
    const run = harness()
    const ok = await runAutosave({
      work: () => Promise.reject(new Error('Disk is not allowed')),
      setStatus: run.setStatus,
      scheduleIdle: run.scheduleIdle,
    })
    expect(ok).toBe(false)
    expect(run.seen.at(-1)).toEqual({ state: ESaveState.Failed, message: 'Disk is not allowed' })
    expect(run.idles).toHaveLength(0)
  })

  it('falls back to a plain message for a thrown non-error', async () => {
    const run = harness()
    await runAutosave({
      work: () => Promise.reject('boom'),
      setStatus: run.setStatus,
      scheduleIdle: run.scheduleIdle,
    })
    expect(run.seen.at(-1)?.message).toBe('Could not save. Try again.')
  })
})
