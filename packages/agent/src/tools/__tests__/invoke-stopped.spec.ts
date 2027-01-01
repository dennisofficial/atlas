import { describe, expect, it } from 'bun:test'

import {
  EToolEffect,
  ToolDefinition,
  toCallId,
  toRunId,
  toThreadId,
  type ToolInvocation,
  type ToolOutcome,
} from '@dltech/atlas-core'
import { z } from 'zod'

import { invokeTool } from '../invoke-tool'

const THREAD = toThreadId('thread-1')
const GRACE_MS = 20

class StuckTool extends ToolDefinition {
  readonly name = 'read'
  readonly description = 'never answers, and ignores its signal'
  readonly effect = EToolEffect.Read
  readonly inputSchema = z.object({})

  async invoke(): Promise<ToolOutcome> {
    return await new Promise<ToolOutcome>(() => undefined)
  }
}

class PoliteTool extends ToolDefinition {
  readonly name = 'bash'
  readonly description = 'answers with what it has once it is stopped'
  readonly effect = EToolEffect.Write
  readonly inputSchema = z.object({})

  async invoke({ signal }: ToolInvocation): Promise<ToolOutcome> {
    return await new Promise<ToolOutcome>((resolve) => {
      signal.addEventListener('abort', () =>
        resolve({ ok: false, reason: 'stopped with partial output' }),
      )
    })
  }
}

const invoke = (args: { definition: ToolDefinition; signal: AbortSignal }) =>
  invokeTool({
    definition: args.definition,
    call: {
      callId: toCallId('call-1'),
      name: args.definition.name,
      input: {},
      effect: args.definition.effect,
      threadId: THREAD,
    },
    signal: args.signal,
    idempotencyKey: `${toRunId('run-1')}:call-1`,
    projectDirectory: '/repo',
    homeDirectory: undefined,
    activeWorktree: undefined,
    threadId: THREAD,
    onOutput: undefined,
    logPort: undefined,
    stopGraceMs: GRACE_MS,
  })

const settledWithin = (args: { outcome: Promise<ToolOutcome>; ms: number }) =>
  Promise.race([
    args.outcome,
    new Promise<'still running'>((resolve) => setTimeout(() => resolve('still running'), args.ms)),
  ])

describe('invokeTool when the turn is stopped', () => {
  it.each(['stop', 'agent_stop'])('gives up on a stuck tool after %s', async (reason) => {
    const abort = new AbortController()
    const outcome = invoke({ definition: new StuckTool(), signal: abort.signal })
    abort.abort(reason)

    expect(await settledWithin({ outcome, ms: 1_000 })).toMatchObject({
      ok: false,
      reason: expect.stringContaining('read'),
    })
  })

  it('keeps the answer of a tool that settles on the stop', async () => {
    const abort = new AbortController()
    const outcome = invoke({ definition: new PoliteTool(), signal: abort.signal })
    abort.abort('stop')

    expect(await outcome).toEqual({ ok: false, reason: 'stopped with partial output' })
  })

  it('never gives up on a tool a handoff cut, because the next host collects its result', async () => {
    const abort = new AbortController()
    const outcome = invoke({ definition: new StuckTool(), signal: abort.signal })
    abort.abort('handoff')

    expect(await settledWithin({ outcome, ms: GRACE_MS * 5 })).toBe('still running')
  })

  it('never gives up on a slow tool nobody stopped', async () => {
    const outcome = invoke({
      definition: new StuckTool(),
      signal: new AbortController().signal,
    })

    expect(await settledWithin({ outcome, ms: GRACE_MS * 5 })).toBe('still running')
  })
})
