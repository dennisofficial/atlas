import { describe, expect, it } from 'bun:test'

import { runBench } from './main'

const ENABLED = process.env.HOST_BENCH === '1'

describe.skipIf(!ENABLED)('host memory bench', () => {
  it('runs the matrix from HOST_BENCH_ARGS', async () => {
    await runBench((process.env.HOST_BENCH_ARGS ?? '').split(' ').filter((arg) => arg !== ''))
    expect(true).toBe(true)
  }, 14_400_000)
})
