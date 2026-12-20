import { describe, expect, test } from 'bun:test'

import { defineEval, expectEval, runEval, scriptedModel } from '../testing'

import { failingEval, passingEval } from './testing-eval-fixture'

describe('runEval', () => {
  test('passes an eval whose assertions hold', async () => {
    const result = await runEval(passingEval())

    expect(result.passed).toBe(true)
    expect(result.failures).toEqual([])
    expect(result.error).toBeUndefined()
    expect(result.assertions.map((assertion) => assertion.name)).toContain(
      'called weather with matching input',
    )
  })

  test('reports every failed assertion with its detail', async () => {
    const result = await runEval(failingEval())

    expect(result.passed).toBe(false)
    expect(result.failures).toHaveLength(1)
    expect(result.failures[0]?.name).toBe('called weather with matching input')
    expect(result.failures[0]?.detail).toContain('Paris')
  })

  test('expectEval throws with a readable message', async () => {
    const failure = await expectEval(failingEval()).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(Error)
    const message = (failure as Error).message
    expect(message).toContain('Eval "mismatched input" failed.')
    expect(message).toContain('called weather with matching input')
    expect(message).toContain('Paris')
  })

  test('a thrown error fails the eval and is reported', async () => {
    const result = await runEval(
      defineEval({
        name: 'throws',
        model: scriptedModel(['never used']),
        createAgent: { analytics: false },
        run: async () => {
          throw new Error('boom')
        },
      }),
    )

    expect(result.passed).toBe(false)
    expect(result.error?.message).toBe('boom')
  })

  test('a timeout fails the eval', async () => {
    const result = await runEval(
      defineEval({
        name: 'slow',
        model: scriptedModel(['x']),
        createAgent: { analytics: false },
        timeoutMs: 20,
        run: async () => {
          await new Promise((resolve) => setTimeout(resolve, 200))
        },
      }),
    )

    expect(result.passed).toBe(false)
    expect(result.error?.message).toContain('did not finish in 20 ms')
  })
})

describe('one definition run more than once', () => {
  test('builds a fresh model and judge for each run', async () => {
    const definition = defineEval({
      name: 'reusable',
      model: () => scriptedModel(['It is sunny in Brooklyn.']),
      judge: () => scriptedModel(['{"score": 0.9, "reason": "names the weather"}']),
      createAgent: { analytics: false },
      run: async (t) => {
        await t.send('What is the weather?')
        t.textContains('sunny')
        await t.judge('the answer reports the weather')
      },
    })

    const first = await runEval(definition)
    const second = await expectEval(definition)

    expect(first.passed).toBe(true)
    expect(second.passed).toBe(true)
  })
})

describe('defineEval', () => {
  test('reports a missing model when the run starts', async () => {
    const result = await runEval(
      defineEval({
        name: 'broken',
        createAgent: { analytics: false },
        run: async () => {},
      }),
    )

    expect(result.passed).toBe(false)
    expect(result.error?.message).toContain('needs a `model`')
  })

  test('rejects both agent and createAgent', () => {
    expect(() =>
      defineEval({
        name: 'broken',
        agent: {} as never,
        createAgent: {},
        run: async () => {},
      }),
    ).toThrow('not both')
  })
})
