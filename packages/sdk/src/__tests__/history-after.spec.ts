import { expect, test } from 'bun:test'

import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { chainHash } from '@dltech/atlas-core'

import { createAgent } from '../index'
import { sqliteRuntime } from '../runtime/sqlite'

test('history after a cursor reads only newer rows and keeps the hash chain', async () => {
  const runtime = sqliteRuntime(':memory:')
  const model = new ScriptedModel([
    { text: 'one', streamMs: 0 },
    { text: 'two', streamMs: 0 },
    { text: 'three', streamMs: 0 },
  ])
  const agent = createAgent({ model, runtime })
  try {
    await agent.send('first')
    await agent.send('second')
    await agent.send('third')
    const all = await agent.history()
    expect(all.length).toBeGreaterThan(3)
    const cut = all[3]
    if (cut === undefined) throw new Error('no row')
    const after = await agent.history({ after: cut.seq })
    expect(after.map((row) => row.seq)).toEqual(
      all.filter((row) => row.seq > cut.seq).map((row) => row.seq),
    )
    expect(after[0]?.prevHash).toBe(chainHash(cut))
    expect(await agent.history({ after: all.at(-1)?.seq ?? 0 })).toEqual([])
  } finally {
    await agent.close?.()
    await runtime.close()
  }
})
