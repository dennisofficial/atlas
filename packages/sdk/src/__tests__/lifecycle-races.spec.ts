import { expect, test } from 'bun:test'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import {
  EAgentStatus,
  ETurnStatus,
  createAgent,
  sqliteRuntime,
  type AgentStatus,
  type TurnResult,
} from '../index'

test('a send that follows an explicit stop starts a new turn exactly once', async () => {
  const runtime = sqliteRuntime(':memory:')
  const model = new ScriptedModel([{ text: 'old message', streamMs: 300 }, { text: 'fresh' }])
  const agent = createAgent({ runtime, model })
  let stop: Promise<AgentStatus> | undefined
  let next: Promise<TurnResult> | undefined
  agent.on('chunk', ({ chunk }) => {
    if (chunk.type !== 'text-delta' || stop) return
    stop = agent.stop()
    next = agent.send('next')
  })
  try {
    expect((await agent.send('go')).status).toBe(ETurnStatus.Interrupted)
    expect((await stop)?.status).toBe(EAgentStatus.Cancelled)
    expect((await next)?.text).toBe('fresh')
    expect(
      (await agent.history()).flatMap((e) => (e.type === 'user-said' ? [e.text] : [])),
    ).toEqual(['go', 'next'])
    expect(model.requests).toHaveLength(2)
  } finally {
    await runtime.close()
  }
})

test('an immediate agent status read does not report idle after send', async () => {
  const runtime = sqliteRuntime(':memory:')
  const agent = createAgent({ runtime, model: new ScriptedModel([{ text: 'hello' }]) })
  const turn = agent.send('go')
  try {
    expect((await agent.status()).status).toBe(EAgentStatus.Running)
  } finally {
    await turn
    await runtime.close()
  }
})
