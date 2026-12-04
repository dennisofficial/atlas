import { describe, expect, it } from 'bun:test'

import { EToolEffect, toCallId, toThreadId, type ToolCall } from '@dltech/atlas-core'

import { resultDraft } from '../tool-result-draft'

const call: ToolCall = {
  callId: toCallId('call-1'),
  name: 'bash',
  input: {},
  effect: EToolEffect.Destructive,
  threadId: toThreadId('thread-1'),
}

describe('resultDraft', () => {
  it('keeps the span detail a tool reported out of the result the model sees', () => {
    const draft = resultDraft({
      call,
      result: {
        ok: true,
        output: { exitCode: 2 },
        modelText: 'Exit code: 2',
        spanDetail: { 'exec.outcome': 'exit', 'exec.exitCode': 2 },
      },
      interrupted: false,
    })

    expect(draft).toEqual({
      type: 'tool-result',
      callId: toCallId('call-1'),
      name: 'bash',
      output: { exitCode: 2 },
      modelText: 'Exit code: 2',
    })
  })

  it('keeps it out of a failed result too', () => {
    const draft = resultDraft({
      call,
      result: {
        ok: false,
        reason: 'the command could not be run',
        spanDetail: { 'exec.outcome': 'exit' },
      },
      interrupted: false,
    })

    expect(draft).toEqual({
      type: 'tool-result',
      callId: toCallId('call-1'),
      name: 'bash',
      output: undefined,
      error: { message: 'the command could not be run' },
    })
  })

  it('carries the usage a model call inside the tool reported', () => {
    const usage = {
      inputTokens: 120,
      outputTokens: 30,
      cacheReadTokens: 100,
      cacheWriteTokens: 20,
      providerId: 'anthropic',
      modelId: 'claude-fable-5',
    }

    const draft = resultDraft({
      call,
      result: { ok: true, output: 'advice', modelText: 'advice', usage },
      interrupted: false,
    })

    expect(draft).toMatchObject({ usage })
  })

  it('carries it on a failed result too', () => {
    const usage = { inputTokens: 120, outputTokens: 0 }

    const draft = resultDraft({
      call,
      result: { ok: false, reason: 'it timed out', usage },
      interrupted: true,
    })

    expect(draft).toMatchObject({ usage, interrupted: true })
  })

  it('copies the tools a search discovered onto the record', () => {
    const draft = resultDraft({
      call,
      result: {
        ok: true,
        output: { text: 'found one' },
        modelText: 'found one',
        discoveredTools: ['mcp__docs__search'],
      },
      interrupted: false,
    })

    expect(draft).toMatchObject({ discoveredTools: ['mcp__docs__search'] })
  })

  it('leaves the field off a result that discovered nothing', () => {
    const draft = resultDraft({
      call,
      result: { ok: true, output: 'ok', modelText: 'ok' },
      interrupted: false,
    })

    expect(draft).not.toHaveProperty('discoveredTools')
  })
})
