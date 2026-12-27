import { describe, expect, test } from 'bun:test'

import {
  EFinishReason,
  toCallId,
  type Chunk,
  type ModelPort,
  type ModelStepResult,
} from '@dltech/atlas-core'
import type { UIMessageChunk } from 'ai'
import { tool } from 'ai'
import { z } from 'zod'

import { createAgent, liveEvents, restoreChat, toUIMessageStream, type Agent } from '../index'

const chunksOf = async (stream: ReadableStream<UIMessageChunk>): Promise<UIMessageChunk[]> =>
  Array.fromAsync(stream)

const noop = tool({
  inputSchema: z.object({}),
  execute: async () => 'noop ran',
})

type Say = {
  text: string
  /** The text the live stream draws. Defaults to `text`, which is what a clean stream does. */
  stream?: string | undefined
  kind?: 'text' | 'reasoning' | undefined
  call?: string | undefined
}

const piecesOf = (text: string): string[] => text.match(/[\s\S]{1,4}/gu) ?? []

/** A model that streams text and commits only the text that says something, as the accumulator does. */
class BlankStepModel implements ModelPort {
  readonly identity = { id: 'blank-step', modelId: 'blank-step-1' }
  private cursor = 0

  constructor(private readonly says: readonly Say[]) {}

  async step(args: {
    onChunk?: ((chunk: Chunk) => Chunk | null) | undefined
  }): Promise<ModelStepResult> {
    const say = this.says[this.cursor] ?? { text: '' }
    this.cursor += 1
    const kind = say.kind ?? 'text'
    const id = `${kind}-${String(this.cursor)}`
    const streamed = say.stream ?? say.text
    if (streamed !== '') {
      args.onChunk?.({ type: `${kind}-start`, id })
      for (const text of piecesOf(streamed)) args.onChunk?.({ type: `${kind}-delta`, id, text })
      args.onChunk?.({ type: `${kind}-end`, id })
    }
    const toolCalls =
      say.call === undefined
        ? []
        : [{ callId: toCallId(say.call), name: 'noop', input: {}, precedingParts: 1 }]
    if (say.call !== undefined)
      args.onChunk?.({ type: 'tool-call', callId: toCallId(say.call), name: 'noop', input: {} })
    return {
      parts: say.text.trim() === '' ? [] : [{ type: kind, text: say.text }],
      toolCalls,
      finishReason: toolCalls.length > 0 ? EFinishReason.ToolCalls : EFinishReason.Stop,
    }
  }
}

type Drawn = { kind: 'text' | 'reasoning'; text: string }

/** The text each streamed block drew, in the order the stream opened it. */
const drawnBlocks = (chunks: readonly UIMessageChunk[]): Drawn[] => {
  const order: { kind: 'text' | 'reasoning'; text: string }[] = []
  const byId = new Map<string, { kind: 'text' | 'reasoning'; text: string }>()
  for (const chunk of chunks) {
    if (chunk.type === 'text-start' || chunk.type === 'reasoning-start') {
      const block = { kind: chunk.type === 'text-start' ? 'text' : 'reasoning', text: '' } as const
      byId.set(chunk.id, block)
      order.push(block)
      continue
    }
    if (chunk.type !== 'text-delta' && chunk.type !== 'reasoning-delta') continue
    const block = byId.get(chunk.id)
    if (block !== undefined) block.text += chunk.delta
  }
  return order.map((block) => ({ ...block }))
}

const drawnTexts = (chunks: readonly UIMessageChunk[]): string[] =>
  drawnBlocks(chunks)
    .filter((block) => block.kind === 'text' && block.text.trim() !== '')
    .map((block) => block.text)

const storedBlocks = async (args: {
  agent: Agent
  includeReasoning?: boolean
}): Promise<Drawn[]> => {
  const restored = await restoreChat({
    agent: args.agent,
    ...(args.includeReasoning === true ? { includeReasoning: true } : {}),
  })
  return restored.messages
    .filter((message) => message.role === 'assistant')
    .flatMap((message) =>
      message.parts.flatMap((part) =>
        part.type === 'text' || (part.type === 'reasoning' && args.includeReasoning === true)
          ? [{ kind: part.type, text: part.text }]
          : [],
      ),
    )
}

const run = async (args: {
  says: readonly Say[]
  includeReasoning?: boolean
}): Promise<{ chunks: UIMessageChunk[]; stored: Drawn[] }> => {
  const agent = createAgent({
    model: new BlankStepModel(args.says),
    tools: { noop },
    analytics: false,
  })
  const live = chunksOf(
    toUIMessageStream(
      liveEvents(agent),
      args.includeReasoning === true ? { includeReasoning: true } : {},
    ),
  )

  await agent.send('go')
  const chunks = await live
  return {
    chunks,
    stored: await storedBlocks({
      agent,
      ...(args.includeReasoning === undefined ? {} : { includeReasoning: args.includeReasoning }),
    }),
  }
}

const visibleOf = (text: string): string => text.replace(/\s/gu, '')

const drawnTextOf = (
  chunks: readonly UIMessageChunk[],
  kind: 'text' | 'reasoning' = 'text',
): string =>
  drawnBlocks(chunks)
    .filter((block) => block.kind === kind)
    .map((block) => block.text)
    .join('')

const storedTextOf = (stored: readonly Drawn[], kind: 'text' | 'reasoning' = 'text'): string =>
  stored
    .filter((block) => block.kind === kind)
    .map((block) => block.text)
    .join('')

describe('a committed block after an uncommitted streamed block', () => {
  test('a blank streamed block does not make later text draw twice', async () => {
    const { chunks, stored } = await run({
      says: [
        { text: 'First line.', call: 'c1' },
        { text: '\n\n', stream: '\n\n', call: 'c2' },
        { text: 'Second line.' },
      ],
    })

    expect(stored.map((block) => block.text)).toEqual(['First line.', 'Second line.'])
    expect(visibleOf(drawnTextOf(chunks))).toBe('Firstline.Secondline.')
  })

  test('two equal texts in one turn each draw once', async () => {
    const { chunks, stored } = await run({
      says: [{ text: 'Same line.', call: 'c1' }, { text: 'Same line.' }],
    })

    expect(drawnTexts(chunks)).toEqual(['Same line.', 'Same line.'])
    expect(drawnTextOf(chunks)).toBe(storedTextOf(stored))
  })

  test('a white-space block that prefixes a later text does not redraw its tail', async () => {
    const { chunks, stored } = await run({
      says: [{ text: '\n\n', stream: '\n\n', call: 'c1' }, { text: '\n\nHello.' }],
    })

    expect(stored.map((block) => block.text)).toEqual(['\n\nHello.'])
    expect(visibleOf(drawnTextOf(chunks))).toBe('Hello.')
  })

  test('a committed block the stream never drew is drawn once', async () => {
    const { chunks, stored } = await run({
      says: [{ text: 'Only the row says this.', stream: '' }],
    })

    expect(stored.map((block) => block.text)).toEqual(['Only the row says this.'])
    expect(drawnTextOf(chunks)).toBe('Only the row says this.')
  })

  test('a block the stream drew only as a prefix is completed once', async () => {
    const { chunks, stored } = await run({
      says: [{ text: 'First line.', stream: 'First' }],
    })

    expect(stored.map((block) => block.text)).toEqual(['First line.'])
    expect(drawnTextOf(chunks)).toBe('First line.')
  })

  test('an uncommitted reasoning block does not repeat later reasoning', async () => {
    const { chunks, stored } = await run({
      includeReasoning: true,
      says: [
        { kind: 'reasoning', text: '', stream: '   ', call: 'c1' },
        { kind: 'reasoning', text: 'Second thought.', call: 'c2' },
        { text: 'Answer.' },
      ],
    })

    expect(drawnBlocks(chunks).filter((block) => block.kind === 'reasoning')).toEqual([
      { kind: 'reasoning', text: '   ' },
      { kind: 'reasoning', text: 'Second thought.' },
    ])
    expect(stored.map((block) => block.text)).toEqual(['Second thought.', 'Answer.'])
    expect(drawnTextOf(chunks, 'reasoning')).toBe('   Second thought.')
    expect(visibleOf(drawnTextOf(chunks, 'reasoning'))).toBe('Secondthought.')
  })
})
