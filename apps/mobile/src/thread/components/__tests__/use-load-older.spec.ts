import { describe, expect, it } from 'bun:test'

import { loadOlderThenReveal } from '../use-load-older'

const run = async ({ added, nearTop }: { added: number | Error; nearTop: boolean }) => {
  const revealed: (string | undefined)[] = []
  await loadOlderThenReveal({
    load: () => (added instanceof Error ? Promise.reject(added) : Promise.resolve(added)),
    firstRowId: 'r0',
    isNearTop: () => nearTop,
    reveal: (firstRowIdBefore) => revealed.push(firstRowIdBefore),
  })
  return revealed
}

describe('loadOlderThenReveal', () => {
  it('reveals the prepended rows when the reader is still near the top', async () => {
    expect(await run({ added: 5, nearTop: true })).toEqual(['r0'])
  })

  it('does not reveal when the reader scrolled away', async () => {
    expect(await run({ added: 5, nearTop: false })).toEqual([])
  })

  it('does not reveal when nothing was added', async () => {
    expect(await run({ added: 0, nearTop: true })).toEqual([])
  })

  it('does not reveal and does not throw when the load fails', async () => {
    expect(await run({ added: new Error('offline'), nearTop: true })).toEqual([])
  })
})
