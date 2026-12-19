import { describe, expect, test } from 'bun:test'

import { tool } from 'ai'
import { z } from 'zod'

import type { AgentEvent } from '../events'
import { collectAgentEvents, defineEval, expectEval, runEval, scriptedModel } from '../testing'

const weatherTool = tool({
  description: 'read the weather',
  inputSchema: z.object({ city: z.string() }),
  execute: async ({ city }) => `${city}: sunny`,
})

const passingEval = () =>
  defineEval({
    name: 'weather answer',
    createAgent: { tools: { weather: weatherTool }, analytics: false },
    model: scriptedModel([
      { toolCalls: [{ name: 'weather', input: { city: 'Brooklyn' } }] },
      { text: 'It is sunny in Brooklyn.' },
    ]),
    run: async (t) => {
      await t.send('What is the weather in Brooklyn?')
      t.succeeded()
      t.calledTool('weather', { city: 'Brooklyn' })
      t.didNotCallTool('refund')
      t.textContains('sunny')
      t.textMatches(/Brooklyn\.$/)
      t.stepsUnder(4)
    },
  })

const failingEval = () =>
  defineEval({
    name: 'mismatched input',
    createAgent: { tools: { weather: weatherTool }, analytics: false },
    model: scriptedModel([{ toolCalls: [{ name: 'weather', input: { city: 'Paris' } }] }, 'Done.']),
    run: async (t) => {
      await t.send('What is the weather in Brooklyn?')
      t.calledTool('weather', { city: 'Brooklyn' })
    },
  })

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

describe('collectAgentEvents', () => {
  test('collects the events a turn emits', async () => {
    const result = await runEval(
      defineEval({
        name: 'collector',
        model: scriptedModel(['hi']),
        createAgent: { analytics: false },
        run: async (t) => {
          const collector = collectAgentEvents(t.agent)
          await t.send('hello')
          await new Promise((resolve) => setTimeout(resolve, 10))
          collector.stop()
          t.check(
            'saw a turn end',
            collector.events.some((event) => event.type === 'turn-end'),
          )
          t.check(
            'saw a step',
            collector.events.some((event) => event.type === 'step-end'),
          )
        },
      }),
    )

    expect(result.passed).toBe(true)
    expect(result.assertions).toHaveLength(2)
  })

  test('stop ends the iteration and runs the reader cleanup', async () => {
    let detached = 0
    const idle = {
      events: () => ({
        [Symbol.asyncIterator]: () => ({
          next: () => new Promise<IteratorResult<never>>(() => undefined),
          return: async () => {
            detached += 1
            return { done: true, value: undefined }
          },
        }),
      }),
    } as unknown as Parameters<typeof collectAgentEvents>[0]

    const collector = collectAgentEvents(idle)
    collector.stop()

    expect(detached).toBe(1)
  })

  test('stop drops an event that arrives while the reader is parked', async () => {
    let resume: ((result: IteratorResult<AgentEvent>) => void) | undefined
    const idle = {
      events: () => ({
        [Symbol.asyncIterator]: () => ({
          next: () => new Promise<IteratorResult<AgentEvent>>((resolve) => (resume = resolve)),
          return: async () => ({ done: true, value: undefined }),
        }),
      }),
    } as unknown as Parameters<typeof collectAgentEvents>[0]

    const collector = collectAgentEvents(idle)
    collector.stop()
    resume?.({ done: false, value: { type: 'turn-end', outcome: {} } as AgentEvent })
    await new Promise((resolve) => setTimeout(resolve, 5))

    expect(collector.events).toHaveLength(0)
  })

  test('stop freezes the list the collector already read', async () => {
    const result = await runEval(
      defineEval({
        name: 'collector stop',
        model: scriptedModel(['hi']),
        createAgent: { analytics: false },
        run: async (t) => {
          const collector = collectAgentEvents(t.agent)
          await t.send('hello')
          await new Promise((resolve) => setTimeout(resolve, 10))
          collector.stop()
          const seen = collector.events.length
          await t.send('again')
          await new Promise((resolve) => setTimeout(resolve, 20))
          t.check('the list stopped growing', collector.events.length === seen, String(seen))
        },
      }),
    )

    expect(result.passed).toBe(true)
  })
})
