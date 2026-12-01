import { describe, expect, it } from 'bun:test'

import {
  runExclusive,
  swapAccountThenRetry,
  switchModelThenRetry,
  whileRepairing,
} from '../run-failure-sequences'

const recorder = () => {
  const calls: string[] = []
  const note = (call: string): void => {
    calls.push(call)
  }
  const noting =
    <T>(call: string, result: T) =>
    async (): Promise<T> => {
      note(call)
      return result
    }
  return { calls, note, noting }
}

describe('swapAccountThenRetry', () => {
  it('activates the account, reloads the accounts, then retries', async () => {
    const { calls, note, noting } = recorder()

    const retried = await swapAccountThenRetry({
      activate: async () => note('activate'),
      reload: () => note('reload'),
      retry: noting('retry', true),
      onActivateFailed: () => note('failed'),
    })

    expect(retried).toBe(true)
    expect(calls).toEqual(['activate', 'reload', 'retry'])
  })

  it('does not retry when the account could not be activated', async () => {
    const { calls, note, noting } = recorder()

    const retried = await swapAccountThenRetry({
      activate: async () => {
        throw new Error('nope')
      },
      reload: () => note('reload'),
      retry: noting('retry', true),
      onActivateFailed: () => note('failed'),
    })

    expect(retried).toBe(false)
    expect(calls).toEqual(['failed'])
  })
})

describe('switchModelThenRetry', () => {
  it('retries only after the model change resolved', async () => {
    const { calls, note, noting } = recorder()

    const retried = await switchModelThenRetry({
      select: async (selection: string) => noting(`select ${selection}`, true)(),
      selection: 'opus',
      retry: noting('retry', true),
      onSelectFailed: () => note('failed'),
    })

    expect(retried).toBe(true)
    expect(calls).toEqual(['select opus', 'retry'])
  })

  it('does not retry when the model change failed', async () => {
    const { calls, note, noting } = recorder()

    const retried = await switchModelThenRetry({
      select: async (selection: string) => noting(`select ${selection}`, false)(),
      selection: 'opus',
      retry: noting('retry', true),
      onSelectFailed: () => note('failed'),
    })

    expect(retried).toBe(false)
    expect(calls).toEqual(['select opus', 'failed'])
  })
})

describe('runExclusive', () => {
  it('blocks a second run while the first is in flight', async () => {
    const guard = { current: false }
    const { calls, note } = recorder()
    let release: () => void = () => undefined
    const first = runExclusive({
      guard,
      run: () =>
        new Promise<void>((resolve) => {
          note('first')
          release = resolve
        }),
    })

    const second = await runExclusive({ guard, run: async () => note('second') })
    release()

    expect(second).toBe(false)
    expect(await first).toBe(true)
    expect(calls).toEqual(['first'])
  })

  it('lets a run start again once the last one settled, even when it threw', async () => {
    const guard = { current: false }

    await runExclusive({
      guard,
      run: async () => {
        throw new Error('boom')
      },
    }).catch(() => undefined)

    expect(guard.current).toBe(false)
    expect(await runExclusive({ guard, run: async () => undefined })).toBe(true)
  })
})

describe('whileRepairing', () => {
  it('marks repairing for the run and clears it after', async () => {
    const { calls, note, noting } = recorder()

    const result = await whileRepairing({
      setRepairing: (repairing) => note(`repairing ${repairing}`),
      run: noting('run', 'done'),
    })

    expect(result).toBe('done')
    expect(calls).toEqual(['repairing true', 'run', 'repairing false'])
  })
})
