import { describe, expect, it } from 'bun:test'
import { z } from 'zod'

import { toEventId } from '../../events/ids'
import { EToolEffect, type ToolDeclaration } from '../../tools/tool'
import type { Assembled, AssembledMessage } from '../assembled'
import { requestHashesOf } from '../request-hash'

const ORIGIN = { eventId: toEventId('event-under-test'), seq: 1 }
const MARKER = { anthropic: { cacheControl: { type: 'ephemeral', ttl: '1h' } } }

const tool = (args: { name: string; description: string }): ToolDeclaration => ({
  name: args.name,
  description: args.description,
  effect: EToolEffect.Read,
  inputSchema: z.object({ path: z.string() }),
})

const assembledWith = (system: Assembled['system']): Assembled => ({ system, messages: [] })

const userText = (args: { text: string; marked?: boolean }): AssembledMessage => ({
  message: {
    role: 'user',
    content: [
      {
        type: 'text',
        text: args.text,
        ...(args.marked === true ? { providerOptions: MARKER } : {}),
      },
    ],
  },
  origin: ORIGIN,
})

const conversation = (count: number): AssembledMessage[] =>
  Array.from({ length: count }, (_, index) => userText({ text: `block ${index}` }))

const messageHashesOf = (messages: readonly AssembledMessage[]): Record<string, string> => {
  const hashes = requestHashesOf({ assembled: { system: [], messages }, tools: [] })
  return Object.fromEntries(Object.entries(hashes).filter(([key]) => key.startsWith('messages.')))
}

const anchorsOf = (hashes: Record<string, string>): string[] =>
  (hashes['messages.anchors'] ?? '').split(',')

describe('requestHashesOf', () => {
  it('gives the same hashes to the same request built twice', () => {
    const build = () =>
      requestHashesOf({
        assembled: assembledWith([{ text: 'prompt', source: 'system-prompt' }]),
        tools: [tool({ name: 'read', description: 'reads' })],
      })
    expect(build()).toEqual(build())
  })

  it('changes only the hash of the system block whose bytes changed, at the same length', () => {
    const tools = [tool({ name: 'read', description: 'reads' })]
    const before = requestHashesOf({
      assembled: assembledWith([
        { text: 'prompt', source: 'system-prompt' },
        { text: '- a\n- b', source: 'memory-index' },
      ]),
      tools,
    })
    const after = requestHashesOf({
      assembled: assembledWith([
        { text: 'prompt', source: 'system-prompt' },
        { text: '- b\n- a', source: 'memory-index' },
      ]),
      tools,
    })
    expect(after['system.memory-index']).not.toBe(before['system.memory-index'])
    expect(after['system.system-prompt']).toBe(before['system.system-prompt'])
    expect(after.tools).toBe(before.tools)
  })

  it('changes the tools hash when the tool order changes', () => {
    const read = tool({ name: 'read', description: 'reads' })
    const write = tool({ name: 'write', description: 'writes' })
    const system = assembledWith([])
    expect(requestHashesOf({ assembled: system, tools: [read, write] }).tools).not.toBe(
      requestHashesOf({ assembled: system, tools: [write, read] }).tools,
    )
  })

  it('ignores the measured fragment sizes, keeping the cache hash on the bytes sent', () => {
    const text = 'prompt'
    const plain = requestHashesOf({
      assembled: assembledWith([{ text, source: 'system-prompt' }]),
      tools: [],
    })
    const measured = requestHashesOf({
      assembled: assembledWith([
        { text, source: 'system-prompt', parts: [{ id: 'identity.atlas', chars: text.length }] },
      ]),
      tools: [],
    })

    expect(measured).toEqual(plain)
  })

  it('hashes the request options so a changed provider option shows', () => {
    const plain = requestHashesOf({ assembled: assembledWith([]), tools: [] })
    const keyed = requestHashesOf({
      assembled: { ...assembledWith([]), requestOptions: { gateway: { sessionId: 't1' } } },
      tools: [],
    })
    expect(keyed.requestOptions).not.toBe(plain.requestOptions)
  })

  it('emits short hex hashes, never the text itself', () => {
    const hashes = requestHashesOf({
      assembled: assembledWith([{ text: 'a secret-looking prompt', source: 'system-prompt' }]),
      tools: [],
    })
    for (const value of Object.values(hashes)) expect(value).toMatch(/^[0-9a-f]{8}$/)
  })
})

describe('requestHashesOf message prefix', () => {
  it('gives the same prefix hashes to the same messages built twice', () => {
    expect(messageHashesOf(conversation(50))).toEqual(messageHashesOf(conversation(50)))
  })

  it('keeps the last four anchors every 15 blocks, the head and the tail', () => {
    const hashes = messageHashesOf(conversation(95))

    expect(anchorsOf(hashes).map((anchor) => anchor.split(':')[0])).toEqual([
      '45',
      '60',
      '75',
      '90',
    ])
    for (const anchor of anchorsOf(hashes)) expect(anchor).toMatch(/^\d+:[0-9a-f]{8}$/)
    expect(hashes['messages.tail']).toMatch(/^95:[0-9a-f]{8}$/)
    expect(hashes['messages.head']).toMatch(/^[0-9a-f]{8}$/)
  })

  it('hashes the whole prefix as the head when it is shorter than one stride', () => {
    const hashes = messageHashesOf(conversation(3))

    expect(hashes['messages.anchors']).toBeUndefined()
    expect(hashes['messages.tail']).toBe(`3:${hashes['messages.head']}`)
  })

  it('ignores a cache marker that moved from one block to another', () => {
    const before = conversation(50)
    before[29] = userText({ text: 'block 29', marked: true })
    const after = conversation(50)
    after[44] = userText({ text: 'block 44', marked: true })

    expect(messageHashesOf(after)).toEqual(messageHashesOf(before))
  })

  it('keeps other provider options in the hash', () => {
    const plain = conversation(5)
    const tagged = conversation(5)
    tagged[2] = {
      ...userText({ text: 'block 2' }),
      message: {
        role: 'user',
        content: [
          {
            type: 'text',
            text: 'block 2',
            providerOptions: { anthropic: { cacheControl: { type: 'ephemeral' }, other: 1 } },
          },
        ],
      },
    }

    expect(messageHashesOf(tagged)['messages.tail']).not.toBe(
      messageHashesOf(plain)['messages.tail'],
    )
  })

  it('changes the head and every anchor when an early block changes', () => {
    const before = conversation(50)
    const after = conversation(50)
    after[3] = userText({ text: 'edited' })

    const beforeHashes = messageHashesOf(before)
    const afterHashes = messageHashesOf(after)
    expect(afterHashes['messages.head']).not.toBe(beforeHashes['messages.head'])
    expect(afterHashes['messages.tail']).not.toBe(beforeHashes['messages.tail'])
    const unchanged = anchorsOf(afterHashes).filter((anchor) =>
      anchorsOf(beforeHashes).includes(anchor),
    )
    expect(unchanged).toEqual([])
  })

  it('keeps earlier anchors when blocks are appended', () => {
    const shorter = anchorsOf(messageHashesOf(conversation(50)))
    const longer = anchorsOf(messageHashesOf(conversation(80)))

    expect(shorter.map((anchor) => anchor.split(':')[0])).toEqual(['15', '30', '45'])
    expect(longer.slice(0, 2)).toEqual(shorter.slice(1))
  })

  it('leaves the anchors and tail alone when a volatile message follows', () => {
    const stable = conversation(50)
    const withVolatile = [
      ...stable,
      { ...userText({ text: 'fresh every step' }), volatile: true as const },
    ]

    expect(messageHashesOf(withVolatile)).toEqual(messageHashesOf(stable))
  })

  it('counts every part of a message as one block', () => {
    const twoParts: AssembledMessage = {
      message: {
        role: 'user',
        content: [
          { type: 'text', text: 'a' },
          { type: 'text', text: 'b' },
        ],
      },
      origin: ORIGIN,
    }

    expect(messageHashesOf([twoParts])['messages.tail']).toMatch(/^2:/)
  })

  it('emits no message hashes for a request without messages', () => {
    expect(messageHashesOf([])).toEqual({})
  })
})
