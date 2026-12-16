import { describe, expect, test } from 'bun:test'

import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  TOOL_SEARCH_NAME,
  type ToolRun,
  type ToolOutcome,
} from '@dltech/atlas-core'
import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { z } from 'zod'

import { createAgent, type AgentEvent } from '../index'

const emptySchema = z.object({}).strict()

const namesOf = (tools: readonly { name: string }[]): readonly string[] => tools.map((t) => t.name)

const textOf = (request: { assembled: unknown }): string => JSON.stringify(request.assembled)

class EchoTool extends SchemaTool<typeof emptySchema> {
  readonly name = 'echo'
  readonly description = 'echo'
  readonly effect = EToolEffect.Read
  readonly inputSchema = z.object({}).strict()
  override readonly pathFields = TAKES_NO_PATHS

  protected override async run(_args: ToolRun<typeof emptySchema>): Promise<ToolOutcome> {
    return { ok: true, output: 'echoed', modelText: 'echoed' }
  }
}

class HiddenTool extends SchemaTool<typeof emptySchema> {
  readonly name = 'hidden'
  readonly description = 'a deferred tool'
  readonly effect = EToolEffect.Read
  readonly inputSchema = z.object({}).strict()
  readonly deferred = true as const
  override readonly pathFields = TAKES_NO_PATHS

  protected override async run(_args: ToolRun<typeof emptySchema>): Promise<ToolOutcome> {
    return { ok: true, output: 'hidden-ran', modelText: 'hidden-ran' }
  }
}

class SlowTool extends SchemaTool<typeof emptySchema> {
  readonly name = 'slow'
  readonly description = 'slow tool'
  readonly effect = EToolEffect.Read
  readonly inputSchema = z.object({}).strict()
  override readonly pathFields = TAKES_NO_PATHS

  constructor(
    private readonly start: () => void,
    private readonly release: Promise<void>,
  ) {
    super()
  }

  protected override async run(_args: ToolRun<typeof emptySchema>): Promise<ToolOutcome> {
    this.start()
    await this.release
    return { ok: true, output: 'slow-done', modelText: 'slow-done' }
  }
}

const collectUntilTurnEnd = async (iterable: AsyncIterable<AgentEvent>): Promise<AgentEvent[]> => {
  const collected: AgentEvent[] = []
  for await (const event of iterable) {
    collected.push(event)
    if (event.type === 'turn-end') break
  }
  return collected
}

describe('agent turns', () => {
  test('send runs a turn, emits text deltas and a completed turn-end', async () => {
    const model = new ScriptedModel([{ text: 'hello world', streamMs: 5 }])
    const agent = createAgent({ model })
    const deltas: string[] = []
    const ends: string[] = []
    agent.on('chunk', (event) => {
      if (event.chunk.type === 'text-delta') deltas.push(event.chunk.text)
    })
    agent.on('turn-end', (event) => ends.push(event.outcome.status))

    const pump = collectUntilTurnEnd(agent.events())
    const outcome = await agent.send('hi')
    const events = await pump

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(deltas.join('')).toBe('hello world')
    expect(ends.at(-1)).toBe(ETurnStatus.Completed)
    expect(events.some((event) => event.type === 'chunk')).toBe(true)
    expect(events.at(-1)?.type).toBe('turn-end')
  })

  test('a tool result appears as an event of type tool-result', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'echo', input: {} }] },
      { text: 'done' },
    ])
    const agent = createAgent({ model, tools: [new EchoTool()] })
    const results: string[] = []
    agent.on('event', (event) => {
      if (event.event.type === 'tool-result') results.push(event.event.name)
    })

    const outcome = await agent.send('go')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(results).toEqual(['echo'])
  })

  test('a deferred tool stays undeclared until tool_search discovers it', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 's1', name: TOOL_SEARCH_NAME, input: { query: 'hidden' } }] },
      { calls: [{ callId: 'h1', name: 'hidden', input: {} }] },
      { text: 'done' },
    ])
    const agent = createAgent({ model, tools: [new HiddenTool()] })

    const outcome = await agent.send('find it')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(namesOf(model.requests[0]?.tools ?? [])).not.toContain('hidden')
    expect(namesOf(model.requests[0]?.tools ?? [])).toContain(TOOL_SEARCH_NAME)
    expect(namesOf(model.requests[1]?.tools ?? [])).toContain('hidden')
  })

  test('a steer mid-turn lands in the next model request and shares the outcome', async () => {
    let started: () => void = () => undefined
    const start = new Promise<void>((resolve) => {
      started = resolve
    })
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'slow', input: {} }] },
      { text: 'done' },
    ])
    const agent = createAgent({ model, tools: [new SlowTool(() => started(), gate)] })

    const first = agent.send('first')
    await start
    const second = agent.send('steer text')
    release()
    const [firstOutcome, secondOutcome] = await Promise.all([first, second])

    expect(firstOutcome.status).toBe(ETurnStatus.Completed)
    expect(secondOutcome.status).toBe(ETurnStatus.Completed)
    expect(textOf(model.requests[1] ?? { assembled: {} })).toContain('steer text')
  })

  test('a send from the turn-end notice starts a new turn', async () => {
    const model = new ScriptedModel([{ text: 'one' }, { text: 'two' }])
    const agent = createAgent({ model })
    const ends: string[] = []
    let secondDone: () => void = () => undefined
    const secondTurn = new Promise<void>((resolve) => {
      secondDone = resolve
    })
    agent.on('turn-end', (event) => {
      ends.push(event.outcome.status)
      if (ends.length === 1) {
        void agent.send('again')
        return
      }
      secondDone()
    })

    const first = await agent.send('start')
    await secondTurn

    expect(first.status).toBe(ETurnStatus.Completed)
    expect(ends).toEqual([ETurnStatus.Completed, ETurnStatus.Completed])
    expect(model.requests.length).toBe(2)
  })

  test('interrupt during a slow step resolves interrupted, and queued steers share it', async () => {
    const model = new ScriptedModel([{ text: 'x'.repeat(60), streamMs: 600 }])
    const agent = createAgent({ model })

    const first = agent.send('go')
    await new Promise((resolve) => setTimeout(resolve, 30))
    const second = agent.send('queued steer')
    agent.interrupt()
    const [firstOutcome, secondOutcome] = await Promise.all([first, second])

    expect(firstOutcome.status).toBe(ETurnStatus.Interrupted)
    expect(secondOutcome.status).toBe(ETurnStatus.Interrupted)
  })

  test('scripted steps can be plain text without streaming', async () => {
    const script: readonly ScriptedModelStep[] = [{ text: 'quiet' }]
    const agent = createAgent({ model: new ScriptedModel(script) })
    const outcome = await agent.send('hello')
    expect(outcome.status).toBe(ETurnStatus.Completed)
  })

  test('enqueue rejects without a runtime', async () => {
    const agent = createAgent({ model: new ScriptedModel([{ text: 'ok' }]) })

    await expect(agent.enqueue('queued')).rejects.toThrow('enqueue requires a durable runtime')
  })

  test('an inline image reaches the model as an image part and is stored with its request id', async () => {
    const model = new ScriptedModel([{ text: 'seen' }])
    const agent = createAgent({ model })
    const data =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/r7Z7VwAAAABJRU5ErkJggg=='

    const outcome = await agent.send({
      text: 'what is this?',
      requestId: 'shot-1',
      images: [{ path: 'shot.png', mediaType: 'image/png', data, width: 1, height: 1 }],
    })

    const parts = model.requests[0]?.assembled.messages.flatMap((entry) =>
      entry.message.role === 'user' ? entry.message.content : [],
    )
    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(parts?.some((part) => part.type === 'image')).toBe(true)
    const said = (await agent.history()).find((event) => event.type === 'user-said')
    expect(said).toMatchObject({
      text: 'what is this?',
      requestId: 'shot-1',
      attachments: [{ name: 'shot.png', mediaType: 'image/png' }],
    })
  })

  test('an image whose bytes are not that type is named to the model, not shown', async () => {
    const model = new ScriptedModel([{ text: 'seen' }])
    const agent = createAgent({ model })

    await agent.send({
      text: 'what is this?',
      images: [
        {
          path: 'shot.png',
          mediaType: 'image/png',
          data: Buffer.from('not a png').toString('base64'),
          width: 1,
          height: 1,
        },
      ],
    })

    const shown = JSON.stringify(model.requests[0]?.assembled.messages)
    expect(shown).not.toContain('"type":"image"')
    expect(shown).toContain('shot.png')
  })
})
