import { describe, expect, it } from 'bun:test'

import { toCallId, type Event, type EventDraft, type RecordBody } from '@dltech/atlas-core'

import { eventsFrom, said } from '../../rewind/__tests__/fixture'
import {
  DENSE_CHARS_PER_TOKEN,
  LimitedModel,
  requestCharsOf,
  type ModelRequest,
} from '../../testing/limited-model'
import { REFUSAL_SUMMARY_FAILED, summariseHandler } from '../pod'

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

const run = async (args: { model: LimitedModel; events: Event[] }) => {
  const appended: (EventDraft | RecordBody)[] = []
  const result = await summariseHandler({
    args: { throughSeq: args.events.length - 1 },
    sessionId: 's1',
    inboxId: 7,
    model: args.model,
    visibleEvents: () => args.events,
    logEvents: () => [],
    visibility: () => ({ spans: [] }),
    windowTokens: () => 128_000,
    runningChildren: () => 0,
    runningAgents: () => [],
    append: async (drafts) => {
      appended.push(...drafts)
    },
    log: () => undefined,
  })
  return { appended, result }
}

const rangeOf = (): Event[] =>
  eventsFrom([
    said('audit the repository and keep going until it is done'),
    ...toolRun({ count: 40, chars: 25_000 }),
    said('next'),
  ])

describe('summarise over a context that does not fit', () => {
  it('writes the summary again with a smaller transcript when the context overflows', async () => {
    const model = new LimitedModel('the notes', 128_000)
    const events: Event[] = rangeOf()
    const { appended, result } = await run({ model, events })

    expect(result).toEqual({ kind: 'done' })
    expect(appended[0]).toMatchObject({ summary: 'the notes' })
    expect(model.requests).toHaveLength(2)
    const [first, second] = model.requests
    expect(requestCharsOf(second as ModelRequest)).toBeLessThan(
      requestCharsOf(first as ModelRequest),
    )
    expect(Math.ceil(requestCharsOf(second as ModelRequest) / DENSE_CHARS_PER_TOKEN)).toBeLessThan(
      128_000,
    )
  })

  it('refuses as today when every attempt overflows', async () => {
    const model = new LimitedModel('the notes', 40_000)
    const events: Event[] = rangeOf()
    const { appended, result } = await run({ model, events })

    expect(result.kind).toBe('refused')
    expect(result.kind === 'refused' ? result.reason : '').toContain(REFUSAL_SUMMARY_FAILED)
    expect(appended).toEqual([])
    expect(model.requests).toHaveLength(3)
  })
})
