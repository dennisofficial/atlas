import { describe, expect, it } from 'bun:test'

import { StartAttemptsClearer } from '../start-attempts-clearer'

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

const clearerWith = (outcomes: Array<'ok' | 'fail'>) => {
  const calls: number[] = []
  const plane = {
    clearStartAttempts: async (params: { sessionId: string; epoch: number }) => {
      calls.push(params.epoch)
      if (outcomes.shift() === 'fail') throw new Error('database refused the connection')
      return { ok: true as const }
    },
  }
  const clearer = new StartAttemptsClearer({ plane: plane as never, sessionId: 's1' })
  return { clearer, calls }
}

describe('StartAttemptsClearer', () => {
  it('clears once after a success', async () => {
    const { clearer, calls } = clearerWith(['ok'])
    clearer.forget({ epoch: 3 })
    await settle()
    clearer.forget({ epoch: 3 })
    await settle()
    expect(calls).toEqual([3])
  })

  it('does not call the plane while the epoch is unknown', async () => {
    const { clearer, calls } = clearerWith(['ok'])
    clearer.forget({ epoch: undefined })
    await settle()
    expect(calls).toEqual([])
  })

  it('does not start a second clear while one is in flight', async () => {
    const { clearer, calls } = clearerWith(['ok'])
    clearer.forget({ epoch: 3 })
    clearer.forget({ epoch: 3 })
    await settle()
    expect(calls).toEqual([3])
  })

  it('retries at the next step after a transient failure until it lands', async () => {
    const { clearer, calls } = clearerWith(['fail', 'fail', 'ok'])
    for (let step = 0; step < 5; step += 1) {
      clearer.forget({ epoch: 3 })
      await settle()
    }
    expect(calls).toEqual([3, 3, 3])
  })
})
