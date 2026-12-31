import { describe, expect, it } from 'bun:test'
import { z } from 'zod'

import { toEventId } from '../../events/ids'
import { EToolEffect, type ToolDeclaration } from '../../tools/tool'
import type { Assembled } from '../assembled'
import { requestHashesOf } from '../request-hash'
import { requestSizeOf } from '../request-size'

const WIDE_TEXT = 'naïve — 😀 \ud800 end'
const ORIGIN = { eventId: toEventId('event-under-test'), seq: 1 }

const NOTHING_ASSEMBLED: Assembled = { system: [], messages: [] }

const toolWith = (jsonSchema: unknown): ToolDeclaration => ({
  name: 'read',
  description: 'reads 😀',
  effect: EToolEffect.Read,
  inputSchema: z.object({}),
  jsonSchema,
})

describe('requestHashesOf on recorded requests', () => {
  it('keeps the values already stored on spans, for astral and lone surrogate characters too', () => {
    const hashes = requestHashesOf({
      assembled: {
        system: [{ text: WIDE_TEXT, source: 'system-prompt' }],
        messages: [WIDE_TEXT, 'second'].map((text) => ({
          message: { role: 'user', content: [{ type: 'text', text }] },
          origin: ORIGIN,
        })),
        requestOptions: { gateway: { sessionId: 't1' } },
      },
      tools: [toolWith({ type: 'object' })],
    })

    expect(hashes).toEqual({
      'system.system-prompt': 'ba44b935',
      tools: '835411eb',
      requestOptions: 'f6f369db',
      'messages.head': 'c4a1cf59',
      'messages.tail': '2:c4a1cf59',
    })
  })
})

describe('the tool schemas of a request', () => {
  it('are serialised once for every hash and size of the same tool', () => {
    let serialised = 0
    const schema = {
      toJSON: () => {
        serialised += 1
        return { type: 'object' }
      },
    }

    for (let step = 0; step < 3; step += 1) {
      const tools = [toolWith(schema)]
      requestSizeOf({ assembled: NOTHING_ASSEMBLED, tools })
      requestHashesOf({ assembled: NOTHING_ASSEMBLED, tools })
    }

    expect(serialised).toBe(1)
  })

  it('are measured apart when two tools carry different schemas', () => {
    const narrow = toolWith({ type: 'object' })
    const wide = toolWith({ type: 'object', properties: { path: { type: 'string' } } })
    const sizeOf = (tool: ToolDeclaration) =>
      requestSizeOf({ assembled: NOTHING_ASSEMBLED, tools: [tool] }).total ?? 0
    const hashOf = (tool: ToolDeclaration) =>
      requestHashesOf({ assembled: NOTHING_ASSEMBLED, tools: [tool] }).tools

    expect(sizeOf(wide)).toBeGreaterThan(sizeOf(narrow))
    expect(hashOf(wide)).not.toBe(hashOf(narrow))
  })

  it('count as nothing when a schema cannot be written as JSON Schema', () => {
    const unwritable: ToolDeclaration = {
      name: 'odd',
      description: 'four',
      effect: EToolEffect.Read,
      inputSchema: z.bigint(),
    }

    expect(requestSizeOf({ assembled: NOTHING_ASSEMBLED, tools: [unwritable] }).total).toBe(4)
  })
})
