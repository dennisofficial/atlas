import { describe, expect, it } from 'bun:test'

import { toCallId, type EventDraft, type RecordBody } from '@dltech/atlas-core'

import { eventsFrom, said } from '../../rewind/__tests__/fixture'
import {
  DENSE_CHARS_PER_TOKEN,
  LimitedModel,
  requestCharsOf,
  type ModelRequest,
} from '../../testing/limited-model'
import { rotateNow } from '../pod'

const DENSE = 'x7f3 9a2e c4d1 '

const denseText = (chars: number): string =>
  DENSE.repeat(Math.ceil(chars / DENSE.length)).slice(0, chars)

const toolRun = (args: { count: number; chars: number }): EventDraft[] =>
  Array.from({ length: args.count }, (_held, index) =>
    [1, 2].map((part) =>
      part === 1
        ? {
            type: 'tool-called' as const,
            name: 'bash',
            callId: toCallId(`call-${index}`),
            ordinal: index,
            input: { command: `run ${index}` },
          }
        : {
            type: 'tool-result' as const,
            name: 'bash',
            callId: toCallId(`call-${index}`),
            output: denseText(args.chars),
          },
    ),
  ).flat()

const tokensOf = (chars: number): number => Math.ceil(chars / DENSE_CHARS_PER_TOKEN)

const run = async (args: {
  model: LimitedModel
  drafts: readonly EventDraft[]
  windowTokens?: number | undefined
}) => {
  const events = eventsFrom(args.drafts)
  const appended: (EventDraft | RecordBody)[] = []
  const logged: string[] = []
  const result = await rotateNow({
    model: args.model,
    visibleEvents: () => events,
    windowTokens: args.windowTokens ?? null,
    append: async (drafts) => {
      appended.push(...drafts)
    },
    log: (message) => {
      logged.push(message)
    },
  })
  return { appended, logged, result }
}

const handoffOf = (appended: readonly (EventDraft | RecordBody)[]): string => {
  const first = appended[0]
  if (first === undefined || first.type !== 'rotated') throw new Error('no rotated event')
  return first.handoff
}

describe('rotateNow over a context that does not fit', () => {
  it('writes the handoff again with a smaller transcript when the context overflows', async () => {
    const model = new LimitedModel('the brief', 128_000)
    const { appended, result } = await run({
      model,
      windowTokens: 128_000,
      drafts: [
        said('audit the repository and keep going until it is done'),
        ...toolRun({ count: 40, chars: 25_000 }),
      ],
    })

    expect(result).toEqual({ kind: 'done' })
    expect(handoffOf(appended)).toBe('the brief')
    expect(model.requests).toHaveLength(2)
    const [first, second] = model.requests
    expect(requestCharsOf(second as ModelRequest)).toBeLessThan(
      requestCharsOf(first as ModelRequest),
    )
    expect(tokensOf(requestCharsOf(second as ModelRequest))).toBeLessThan(128_000)
  })

  it('leaves room for the context blocks the rotation carries', async () => {
    const model = new LimitedModel('the brief', 128_000)
    const carried = 'a'.repeat(100_000)
    const { result } = await run({
      model,
      windowTokens: 128_000,
      drafts: [
        said('the request'),
        ...toolRun({ count: 40, chars: 25_000 }),
        { type: 'context-loaded', slot: 'memory-index', key: 'index', content: carried },
      ],
    })

    expect(result).toEqual({ kind: 'done' })
    const last = model.requests[model.requests.length - 1]
    expect(tokensOf(requestCharsOf(last as ModelRequest) + carried.length)).toBeLessThan(128_000)
  })

  it('writes the fallback brief when every attempt overflows', async () => {
    const model = new LimitedModel('the brief', 128_000)
    const { appended, logged, result } = await run({
      model,
      windowTokens: 128_000,
      drafts: [said(denseText(400_000)), ...toolRun({ count: 40, chars: 25_000 })],
    })

    expect(result).toEqual({ kind: 'done' })
    expect(model.requests).toHaveLength(3)
    const handoff = handoffOf(appended)
    expect(handoff).toContain('Atlas wrote this handoff without a model')
    expect(handoff).toContain('the context was too large for the model to write the handoff brief')
    expect(handoff).not.toContain('End of the transcript')
    expect(tokensOf(handoff.length)).toBeLessThan(66_000)
    expect(logged[0]).toContain('the context overflowed')
  })

  it('keeps the operator message word for word while the transcript shrinks around it', async () => {
    const model = new LimitedModel('the brief', 128_000)
    const request = 'keep this request word for word: audit the parser'
    const { result } = await run({
      model,
      windowTokens: 128_000,
      drafts: [said(request), ...toolRun({ count: 40, chars: 25_000 })],
    })

    expect(result).toEqual({ kind: 'done' })
    expect(JSON.stringify(model.requests[0])).toContain(request)
    expect(JSON.stringify(model.requests[1])).toContain(request)
  })
})
