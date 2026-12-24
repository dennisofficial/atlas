import { describe, expect, it } from 'bun:test'

import {
  CallInterruptedError,
  EToolEffect,
  ToolDefinition,
  toCallId,
  toRunId,
  toThreadId,
  type ToolInvocation,
  type ToolOutcome,
} from '@dltech/atlas-core'
import { ESpan, ESpanOutcome } from '@dltech/atlas-observability'
import { RecordingTracer } from '@dltech/atlas-observability/testing'
import { z } from 'zod'

import { HookChain } from '../../hooks/registry'
import { FakeTool } from '../../testing'
import { HookedToolDispatcher } from '../dispatch'
import { InMemoryToolRegistry } from '../registry'

const call = {
  callId: toCallId('call-1'),
  name: 'slow',
  input: {},
  runId: toRunId('run-1'),
  threadId: toThreadId('thread-1'),
}

class InterruptedTool extends ToolDefinition {
  readonly name = 'slow'
  readonly description = 'a tool a drain cut'
  readonly effect = EToolEffect.Read
  readonly inputSchema = z.unknown()

  async invoke(_args: ToolInvocation): Promise<ToolOutcome> {
    throw new CallInterruptedError({ message: 'the command was interrupted before it finished' })
  }
}

class ThrowingTool extends ToolDefinition {
  readonly name = 'slow'
  readonly description = 'a tool that throws'
  readonly effect = EToolEffect.Read
  readonly inputSchema = z.unknown()

  async invoke(_args: ToolInvocation): Promise<ToolOutcome> {
    throw new TypeError('the pipe broke')
  }
}

class DetailedTool extends ToolDefinition {
  readonly name = 'slow'
  readonly description = 'a tool that reports how its command ran'
  readonly effect = EToolEffect.Read
  readonly inputSchema = z.unknown()

  async invoke(_args: ToolInvocation): Promise<ToolOutcome> {
    return {
      ok: true,
      output: 'done',
      modelText: 'done',
      spanDetail: { 'exec.outcome': 'exit', 'exec.exitCode': 2, 'exec.program': 'make' },
    }
  }
}

class StrictTool extends ToolDefinition {
  readonly name = 'slow'
  readonly description = 'a tool with a required field'
  readonly effect = EToolEffect.Read
  readonly inputSchema = z.object({ path: z.string() })

  async invoke(_args: ToolInvocation): Promise<ToolOutcome> {
    return { ok: true, output: 'done', modelText: 'done' }
  }
}

const dispatchUnder = async (args: {
  signal: AbortSignal
  tool?: ToolDefinition | undefined
  handedOff?: (() => boolean) | undefined
  name?: string | undefined
}): Promise<RecordingTracer> => {
  const trace = new RecordingTracer()
  const dispatcher = new HookedToolDispatcher({
    registry: new InMemoryToolRegistry([args.tool ?? new FakeTool('slow', 'done')]),
    hooks: new HookChain({}),
    trace,
  })
  await trace
    .span({
      name: ESpan.Turn,
      root: true,
      run: () =>
        dispatcher.dispatch({
          call: { ...call, name: args.name ?? call.name },
          signal: args.signal,
          projectDirectory: '/repo',
          events: [],
          handedOff: args.handedOff,
        }),
    })
    .catch(() => undefined)
  return trace
}

describe('the tool span outcome', () => {
  it('is ok for a call that ran to its result', async () => {
    const trace = await dispatchUnder({ signal: new AbortController().signal })

    expect(trace.named(ESpan.Tool)[0]?.fields.outcome).toBe(ESpanOutcome.Ok)
  })

  it('is handoff for a call a drain cut, so the next host re-running it is not counted twice', async () => {
    const abort = new AbortController()
    abort.abort('handoff')

    const trace = await dispatchUnder({ signal: abort.signal })

    expect(trace.named(ESpan.Tool)[0]?.fields.outcome).toBe(ESpanOutcome.Handoff)
  })

  it('is handoff for a cut call that threw instead of returning its result', async () => {
    const abort = new AbortController()
    abort.abort('handoff')

    const trace = await dispatchUnder({ signal: abort.signal, tool: new InterruptedTool() })

    expect(trace.named(ESpan.Tool)[0]?.fields.outcome).toBe(ESpanOutcome.Handoff)
  })

  it('is handoff for a call a drain paused, whose result the next host records', async () => {
    const trace = await dispatchUnder({
      signal: new AbortController().signal,
      handedOff: () => true,
    })

    expect(trace.named(ESpan.Tool)[0]?.fields.outcome).toBe(ESpanOutcome.Handoff)
  })

  it('is error for a call that threw on a turn that was not handed off', async () => {
    const trace = await dispatchUnder({
      signal: new AbortController().signal,
      tool: new InterruptedTool(),
    })

    expect(trace.named(ESpan.Tool)[0]?.fields.outcome).toBe(ESpanOutcome.Error)
  })

  it('carries the class of a thrown tool failure, never its message', async () => {
    const trace = await dispatchUnder({
      signal: new AbortController().signal,
      tool: new ThrowingTool(),
    })
    const tool = trace.named(ESpan.Tool)[0]

    expect(tool?.fields.extra).toEqual({ 'error.class': 'TypeError' })
    expect(tool?.fields.outcome).toBe(ESpanOutcome.Error)
  })

  it('times the before and after tool hooks on the tool span, with no span each', async () => {
    const trace = await dispatchUnder({ signal: new AbortController().signal })
    const tool = trace.named(ESpan.Tool)[0]

    const names = trace.spans.map((span) => String(span.name))
    expect(names).not.toContain('tool.hooks')
    expect(names).not.toContain('tool.after-hooks')
    expect(Object.keys(tool?.fields.timings ?? {})).toEqual(['beforeHooks', 'afterHooks'])
    expect(tool?.fields.timings?.beforeHooks).toBeGreaterThanOrEqual(0)
    expect(tool?.fields.timings?.afterHooks).toBeGreaterThanOrEqual(0)
  })

  it('carries the span detail a tool result reported, next to its outcome', async () => {
    const trace = await dispatchUnder({
      signal: new AbortController().signal,
      tool: new DetailedTool(),
    })
    const tool = trace.named(ESpan.Tool)[0]

    expect(tool?.fields.extra).toEqual({
      'exec.outcome': 'exit',
      'exec.exitCode': 2,
      'exec.program': 'make',
    })
    expect(tool?.fields.outcome).toBe(ESpanOutcome.Ok)
  })

  it.each([
    { fault: 'invalid-input', name: 'slow' },
    { fault: 'unknown-tool', name: 'gone' },
  ])('names the $fault fault of a call that never reached its tool', async ({ fault, name }) => {
    const trace = await dispatchUnder({
      signal: new AbortController().signal,
      tool: new StrictTool(),
      name,
    })

    expect(trace.named(ESpan.Tool)[0]?.fields).toMatchObject({
      outcome: ESpanOutcome.Error,
      extra: { 'tool.fault': fault },
    })
  })
})
