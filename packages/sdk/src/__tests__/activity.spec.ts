import { describe, expect, test } from 'bun:test'

import { ToolDispatcher, type DispatchArgs } from '@dltech/atlas-agent'
import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import {
  EFinishReason,
  ModelPort,
  toCallId,
  toRunId,
  toThreadId,
  type ModelStepResult,
} from '@dltech/atlas-core'
import { tool } from 'ai'
import { z } from 'zod'

import { SdkModelTimeoutError, observedDispatcher, observedModel } from '../activity'
import { createAgent } from '../index'

describe('activity', () => {
  test('reports the model call and the tool call as they start', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'echo', input: { query: 'hi' } }] },
      { text: 'done' },
    ])
    const echo = tool({
      description: 'echo the query',
      inputSchema: z.object({ query: z.string() }),
      execute: async ({ query }) => query,
    })
    const activities: string[] = []
    const agent = createAgent({
      model,
      tools: { echo },
      onActivity: (activity) => {
        activities.push(
          activity.tool === undefined ? activity.kind : `${activity.kind}:${activity.tool}`,
        )
      },
    })

    const outcome = await agent.send('go')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(activities).toEqual(['model', 'tool:echo', 'model'])
  })
})

const stepArgs = (signal: AbortSignal): Parameters<ModelPort['step']>[0] =>
  ({ assembled: { system: [], messages: [] }, tools: [], signal }) as Parameters<
    ModelPort['step']
  >[0]

describe('per-call timeouts', () => {
  test('a model call past modelTimeoutMs rejects with SdkModelTimeoutError', async () => {
    const inner = new (class extends ModelPort {
      readonly identity = { id: 'fake', modelId: 'fake' }
      step(): Promise<never> {
        return new Promise(() => undefined)
      }
    })()
    const model = observedModel({ inner, modelTimeoutMs: 10 })

    await expect(model.step(stepArgs(new AbortController().signal))).rejects.toBeInstanceOf(
      SdkModelTimeoutError,
    )
  })

  test('a tool call gets a signal that aborts after its own timeout', async () => {
    const seen: boolean[] = []
    const inner = new (class extends ToolDispatcher {
      async dispatch(args: DispatchArgs) {
        await new Promise((resolve) => setTimeout(resolve, 30))
        seen.push(args.signal.aborted)
        return []
      }
    })()
    const dispatch = observedDispatcher({ inner, toolTimeoutMs: 10 })

    await dispatch.dispatch({
      call: {
        callId: toCallId('c1'),
        name: 'slow',
        input: {},
        runId: toRunId('run-1'),
        threadId: toThreadId('t'),
      },
      signal: new AbortController().signal,
      projectDirectory: process.cwd(),
      events: [],
    })

    expect(seen).toEqual([true])
  })

  test('a per-tool timeout wins over the default', async () => {
    const delays: number[] = []
    const inner = new (class extends ToolDispatcher {
      async dispatch(args: DispatchArgs) {
        const started = Date.now()
        await new Promise((resolve) => setTimeout(resolve, 20))
        delays.push(Date.now() - started)
        expect(args.signal.aborted).toBe(false)
        return []
      }
    })()
    const dispatch = observedDispatcher({ inner, toolTimeoutMs: 5, toolTimeouts: { slow: 1000 } })

    await dispatch.dispatch({
      call: {
        callId: toCallId('c1'),
        name: 'slow',
        input: {},
        runId: toRunId('run-1'),
        threadId: toThreadId('t'),
      },
      signal: new AbortController().signal,
      projectDirectory: process.cwd(),
      events: [],
    })

    expect(delays.length).toBe(1)
  })
})

describe('a throwing activity listener', () => {
  const report = (): void => {
    throw new Error('observer failed')
  }

  test('does not fail a model call', async () => {
    const inner = new (class extends ModelPort {
      readonly identity = { id: 'fake', modelId: 'fake' }
      step(): Promise<ModelStepResult> {
        return Promise.resolve({
          parts: [{ type: 'text', text: 'model-success' }],
          toolCalls: [],
          finishReason: EFinishReason.Stop,
        })
      }
    })()
    const model = observedModel({ inner, onActivity: report })

    const result = await model.step(stepArgs(new AbortController().signal))

    expect(result.parts).toEqual([{ type: 'text', text: 'model-success' }])
  })

  test('does not fail a tool call', async () => {
    const inner = new (class extends ToolDispatcher {
      dispatch(): Promise<readonly never[]> {
        return Promise.resolve([])
      }
    })()
    const dispatch = observedDispatcher({ inner, onActivity: report })

    await expect(
      dispatch.dispatch({
        call: {
          callId: toCallId('c1'),
          name: 'echo',
          input: {},
          runId: toRunId('run-1'),
          threadId: toThreadId('t'),
        },
        signal: new AbortController().signal,
        projectDirectory: process.cwd(),
        events: [],
      }),
    ).resolves.toEqual([])
  })

  test('does not fail an agent turn', async () => {
    const agent = createAgent({
      model: new ScriptedModel([{ text: 'done' }]),
      analytics: false,
      onActivity: report,
    })
    try {
      expect((await agent.send('go')).status).toBe(ETurnStatus.Completed)
    } finally {
      await agent.close?.()
    }
  })
})
