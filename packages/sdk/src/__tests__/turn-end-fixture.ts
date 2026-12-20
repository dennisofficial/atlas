import { expect } from 'bun:test'

import type { TurnOutcome } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { ModelPort, type ModelStepResult } from '@dltech/atlas-core'
import { z } from 'zod'

import type { Agent, TurnCost } from '../index'

export const usage = { inputTokens: 5, outputTokens: 2 }

export const answerSchema = z.object({ ok: z.boolean() })

export const endsOf = (agent: Agent): TurnOutcome[] => {
  const outcomes: TurnOutcome[] = []
  agent.on('turn-end', ({ outcome }) => outcomes.push(outcome))
  return outcomes
}

export const until = async (ready: () => boolean): Promise<void> => {
  while (!ready()) await Bun.sleep(1)
}

export const drain = async (stream: ReadableStream): Promise<void> => {
  const reader = stream.getReader()
  const flush = async (): Promise<void> => {
    for (;;) {
      const step = await reader.read()
      if (step.done) return
    }
  }
  await Promise.race([
    flush(),
    Bun.sleep(2000).then(() => {
      throw new Error('the stream did not end')
    }),
  ])
}

export const expectUsage = (cost: TurnCost | undefined): void => {
  expect(cost).toMatchObject({ inputTokens: usage.inputTokens, outputTokens: usage.outputTokens })
}

export class HangModel extends ModelPort {
  readonly identity = { id: 'hang', modelId: 'hang' }
  step(): Promise<ModelStepResult> {
    return new Promise(() => undefined)
  }
}

export const blocked = (): ScriptedModel =>
  new ScriptedModel(
    [{ text: 'never reaches the store', gateFile: 'block.txt' }],
    { id: 'scripted', modelId: 'scripted-1' },
    () => false,
  )
