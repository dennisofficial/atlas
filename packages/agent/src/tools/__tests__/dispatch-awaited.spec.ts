import { describe, expect, it } from 'bun:test'

import {
  EStage,
  EToolEffect,
  ToolDefinition,
  toCallId,
  toRunId,
  toThreadId,
  type ToolInvocation,
  type ToolOutcome,
} from '@dltech/atlas-core'
import { z } from 'zod'

import { HookChain, type AfterToolHook } from '../../hooks/registry'
import { HookedToolDispatcher } from '../dispatch'
import { InMemoryToolRegistry } from '../registry'

const BUDGET_MS = 20
const HOOK_MS = 80

class EchoTool extends ToolDefinition {
  readonly name = 'echo'
  readonly description = 'echo'
  readonly effect = EToolEffect.Read
  readonly inputSchema = z.object({})

  async invoke(_args: ToolInvocation): Promise<ToolOutcome> {
    return { ok: true, output: {}, modelText: 'echoed' }
  }
}

const slowHook = (args: { awaited: boolean; finished: string[] }): AfterToolHook => ({
  name: 'slow',
  order: { stage: EStage.Observe, nudge: 0 },
  ...(args.awaited ? { awaited: true as const } : {}),
  run: async () => {
    await new Promise((resolve) => setTimeout(resolve, HOOK_MS))
    args.finished.push('slow')
    return {}
  },
})

const dispatchWith = async (hook: AfterToolHook): Promise<string[]> => {
  const mishaps: string[] = []
  await new HookedToolDispatcher({
    registry: new InMemoryToolRegistry([new EchoTool()]),
    hooks: new HookChain({
      afterTool: [hook],
      budgetMs: BUDGET_MS,
      onMishap: (mishap) => mishaps.push(mishap.kind),
    }),
  }).dispatch({
    call: {
      callId: toCallId('call-1'),
      name: 'echo',
      input: {},
      runId: toRunId('run-1'),
      threadId: toThreadId('thread-1'),
    },
    signal: new AbortController().signal,
    projectDirectory: '/repo',
    events: [],
  })
  return mishaps
}

describe('an afterTool hook past its budget', () => {
  it('holds the call result until an awaited hook finishes', async () => {
    const finished: string[] = []

    const mishaps = await dispatchWith(slowHook({ awaited: true, finished }))

    expect(finished).toEqual(['slow'])
    expect(mishaps).toEqual([])
  })

  it('lets the call result go when a bounded hook overruns', async () => {
    const finished: string[] = []

    const mishaps = await dispatchWith(slowHook({ awaited: false, finished }))

    expect(finished).toEqual([])
    expect(mishaps).toEqual(['overran'])
  })
})
