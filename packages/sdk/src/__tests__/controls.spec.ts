import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import { toRunId } from '@dltech/atlas-core'
import { z } from 'zod'

import { SdkOutputError, TurnControls, type ControlResult } from '../controls/index'

const completed = (text?: string): ControlResult => ({
  status: ETurnStatus.Completed,
  runId: toRunId('run_1'),
  text,
})

describe('turn controls: output instructions', () => {
  test('no output leaves the system prompt untouched', () => {
    const turn = new TurnControls({})
    expect(turn.systemPrompt(undefined)).toBeUndefined()
    expect(turn.systemPrompt('be brief')).toBe('be brief')
  })

  test('an output schema is described in the system prompt', () => {
    const turn = new TurnControls({ output: z.object({ answer: z.string() }) })
    const prompt = turn.systemPrompt('be brief')
    expect(prompt?.startsWith('be brief\n\n')).toBe(true)
    expect(prompt).toContain('"answer"')
    expect(prompt).toContain('JSON')
    expect(turn.systemPrompt()).toContain('JSON')
  })
})

describe('turn controls: typed output', () => {
  const shape = z.object({ answer: z.string() })

  test('a JSON reply becomes typed output', async () => {
    const turn = new TurnControls({ output: shape })
    const finished = await turn.finish(completed('{"answer":"42"}'))
    expect(finished.output).toEqual({ answer: '42' })
    expect(finished.stopReason).toBeUndefined()
  })

  test('a fenced JSON reply is accepted', async () => {
    const turn = new TurnControls({ output: shape })
    const finished = await turn.finish(completed('```json\n{"answer":"42"}\n```'))
    expect(finished.output).toEqual({ answer: '42' })
  })

  test('a reply that is not the declared shape fails instead of escaping unvalidated', async () => {
    const turn = new TurnControls({ output: shape })
    await expect(turn.finish(completed('{"answer":42}'))).rejects.toThrow(SdkOutputError)
  })

  test('a reply that is not JSON fails', async () => {
    const turn = new TurnControls({ output: shape })
    await expect(turn.finish(completed('all done!'))).rejects.toThrow(SdkOutputError)
  })

  test('a turn without a final reply carries no output and no error', async () => {
    const turn = new TurnControls({ output: shape })
    const result: ControlResult<{ answer: string }> = {
      status: ETurnStatus.Interrupted,
      runId: toRunId('run_1'),
      committed: true,
      text: undefined,
    }
    const finished = await turn.finish(result)
    expect(finished.output).toBeUndefined()
  })

  test('no output option leaves the result alone', async () => {
    const turn = new TurnControls({})
    const finished = await turn.finish(completed('{"answer":"42"}'))
    expect(finished.output).toBeUndefined()
  })
})
