import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, mock, test } from 'bun:test'

import { ScriptedModel } from '@dltech/atlas-agent/testing'

import { createAgent } from '../create-agent'
import type { AgentRuntime, EnqueueArgs } from '../runtime'
import { sqliteRuntime } from '../runtime/backends'
import type { SendInput } from '../types'
import { runAgentTurnStep } from '../workflow/step'

type Wake = { token: string; payload: unknown }

const resumed: Wake[] = []

mock.module('workflow/api', () => ({
  resumeHook: async (token: string, payload: unknown) => {
    resumed.push({ token, payload })
  },
  start: async () => {
    throw new Error('start is not part of this test')
  },
}))

const { sendAgentInput } = await import('../workflow/handlers')

const runtimeOf = (): {
  runtime: AgentRuntime
  drafts: SendInput[]
  keys: (string | undefined)[]
} => {
  const drafts: SendInput[] = []
  const keys: (string | undefined)[] = []
  const runtime = {
    kind: 'fake',
    leaseMs: 1_000,
    enqueue: async (args: EnqueueArgs) => {
      keys.push(args.idempotencyKey)
      if (args.draft.type === 'user-said') drafts.push(args.draft.text)
      return drafts.length
    },
    claim: async () => {
      throw new Error('claim is not part of this test')
    },
    load: async () => [],
    close: async () => undefined,
  } satisfies AgentRuntime
  return { runtime, drafts, keys }
}

describe('sendAgentInput', () => {
  test('writes the message once and wakes the run with a bare wake', async () => {
    const { runtime, drafts, keys } = runtimeOf()
    resumed.length = 0

    await sendAgentInput({ runtime, threadId: 'thread-1', input: 'more', idempotencyKey: 'm-1' })

    expect(drafts).toEqual(['more'])
    expect(keys).toEqual(['m-1'])
    expect(resumed).toEqual([{ token: 'atlas-input:thread-1', payload: { threadId: 'thread-1' } }])
  })

  test('a woken step reads the one message the handler wrote', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'sdk-wake-'))
    const runtime = sqliteRuntime(join(directory, 'thread.sqlite'))
    const build = (script: readonly { text: string }[]) => () =>
      createAgent({
        model: new ScriptedModel(script),
        runtime,
        threadId: 'wf-wake',
        analytics: false,
      })

    await runAgentTurnStep({
      createAgent: build([{ text: 'first' }]),
      threadId: 'wf-wake',
      jobId: 'run-4:0',
      input: 'hello',
    })
    await sendAgentInput({
      runtime,
      threadId: 'wf-wake',
      input: 'more',
      idempotencyKey: 'm-4',
    })

    const turn = await runAgentTurnStep({
      createAgent: build([{ text: 'second' }]),
      threadId: 'wf-wake',
      jobId: 'run-4:1',
    })
    expect(turn.text).toBe('second')

    const history = await runtime.load('wf-wake')
    const said = history.filter((row) => (row as { type: string }).type === 'user-said')
    expect(said.map((row) => (row as { text: string }).text)).toEqual(['hello', 'more'])
  })
})
