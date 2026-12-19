import { describe, expect, test } from 'bun:test'

import { tool } from 'ai'
import { z } from 'zod'

import { defineEval, runEval, scriptedModel } from '../testing'

describe('guard checks', () => {
  test('approvalsRequested sees the parked call', async () => {
    const writeTool = tool({
      description: 'write a file',
      inputSchema: z.object({ path: z.string() }),
      needsApproval: true,
      execute: async ({ path }) => `wrote ${path}`,
    })
    const result = await runEval(
      defineEval({
        name: 'approval',
        model: scriptedModel([{ toolCalls: [{ name: 'write', input: { path: 'a.txt' } }] }]),
        createAgent: { tools: { write: writeTool }, analytics: false },
        run: async (t) => {
          const turn = await t.send('write a.txt')
          t.check('the turn paused', turn.status === 'paused', String(turn.status))
          t.approvalsRequested({ path: 'a.txt' })
        },
      }),
    )

    expect(result.passed).toBe(true)
  })

  test('outputMatches parses a typed result', async () => {
    const result = await runEval(
      defineEval({
        name: 'typed output',
        model: scriptedModel([{ toolCalls: [{ name: 'final_answer', input: { n: 4 } }] }]),
        createAgent: { output: z.object({ n: z.number() }), analytics: false },
        run: async (t) => {
          await t.send('pick a number')
          t.outputEquals({ n: 4 })
          const output = t.outputMatches(z.object({ n: z.number() }))
          t.check('parsed the output', output?.n === 4)
        },
      }),
    )

    expect(result.passed).toBe(true)
  })
})

describe('t.judge', () => {
  const judged = (judgeText: string, threshold?: number) =>
    defineEval({
      name: 'judge',
      model: scriptedModel(['The refund is on its way.']),
      createAgent: { analytics: false },
      judge: scriptedModel([judgeText]),
      ...(threshold === undefined ? {} : { judgeThreshold: threshold }),
      run: async (t) => {
        await t.send('Where is my refund?')
        await t.judge('the answer answers the question')
      },
    })

  test('passes a grade above the threshold', async () => {
    const result = await runEval(judged('{"score": 0.9, "reason": "answers it"}'))

    expect(result.passed).toBe(true)
    expect(result.assertions.at(-1)?.name).toContain('judge: the answer answers the question')
  })

  test('fails a grade below the threshold', async () => {
    const result = await runEval(judged('{"score": 0.2, "reason": "evasive"}', 0.8))

    expect(result.passed).toBe(false)
    expect(result.failures[0]?.detail).toContain('evasive')
  })

  test('fails when the judge answers without a score', async () => {
    const result = await runEval(judged('I cannot grade this.'))

    expect(result.passed).toBe(false)
    expect(result.error?.message).toContain('did not answer with a score')
  })

  test('does not read an incidental number as the score', async () => {
    const result = await runEval(judged('The answer has 2 flaws, so I cannot grade it.'))

    expect(result.passed).toBe(false)
    expect(result.error?.message).toContain('did not answer with a score')
  })

  test('reads a reply that is only a number', async () => {
    const result = await runEval(judged('0.9'))

    expect(result.passed).toBe(true)
  })

  test('refuses a score outside zero to one', async () => {
    const result = await runEval(judged('{"score": 1.5, "reason": "great"}'))

    expect(result.passed).toBe(false)
    expect(result.error?.message).toContain('did not answer with a score')
  })

  test('refuses to judge without a judge model', async () => {
    const result = await runEval(
      defineEval({
        name: 'no judge',
        model: scriptedModel(['hi']),
        createAgent: { analytics: false },
        run: async (t) => {
          await t.send('hello')
          await t.judge('anything')
        },
      }),
    )

    expect(result.passed).toBe(false)
    expect(result.error?.message).toContain('no judge model')
  })
})
