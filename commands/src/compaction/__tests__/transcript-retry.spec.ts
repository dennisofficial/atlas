import { describe, expect, it } from 'bun:test'

import { toCallId, type Event, type EventDraft } from '@dltech/atlas-core'

import { eventsFrom } from '../../rewind/__tests__/fixture'
import { overflowMessageOf } from '../../testing/limited-model'
import { TranscriptOverflowError, writeWithFittingTranscript } from '../transcript-retry'

const DENSE = 'x7f3 9a2e c4d1 '

const denseText = (chars: number): string =>
  DENSE.repeat(Math.ceil(chars / DENSE.length)).slice(0, chars)

const toolRun = (args: { count: number; chars: number }): Event[] =>
  eventsFrom(
    Array.from({ length: args.count }, (_held, index) => [
      {
        type: 'tool-called' as const,
        name: 'bash',
        callId: toCallId(`call-${index}`),
        ordinal: index,
        input: { command: `run ${index}` },
      },
      {
        type: 'tool-result' as const,
        name: 'bash',
        callId: toCallId(`call-${index}`),
        output: denseText(args.chars),
      },
    ]).flat() as EventDraft[],
  )

const write = (args: {
  events: ReturnType<typeof toolRun>
  write: (transcript: string) => Promise<string>
  signal?: AbortSignal | undefined
  windowTokens?: number | null | undefined
}) =>
  writeWithFittingTranscript({
    events: args.events,
    fromSeq: 0,
    throughSeq: args.events.length,
    windowTokens: args.windowTokens ?? 128_000,
    requestCharsOf: (transcript) => transcript.length,
    timeoutMs: 600_000,
    signal: args.signal,
    write: ({ transcript }) => args.write(transcript),
  })

describe('writeWithFittingTranscript', () => {
  it('writes again with a smaller transcript when the provider refuses the first for size', async () => {
    const events = toolRun({ count: 40, chars: 25_000 })
    const sent: number[] = []
    const written = await write({
      events,
      write: async (transcript) => {
        sent.push(transcript.length)
        if (sent.length === 1) throw new Error(overflowMessageOf({ got: 189_000, max: 128_000 }))
        return 'the brief'
      },
    })

    expect(written.result).toBe('the brief')
    expect(written.attempts).toBe(2)
    expect(written.transcriptChars).toEqual(sent)
    expect(sent[1] as number).toBeLessThan((sent[0] as number) * 0.7)
  })

  it('computes the next budget from the measured count and keeps a margin', async () => {
    const events = toolRun({ count: 40, chars: 25_000 })
    const sent: number[] = []
    let measured = 0
    await write({
      events,
      write: async (transcript) => {
        sent.push(transcript.length)
        if (sent.length === 1) {
          measured = transcript.length
          throw new Error(overflowMessageOf({ got: Math.ceil(measured / 1.9), max: 128_000 }))
        }
        return 'the brief'
      },
    })

    const budget = (128_000 - 8_000) * 1.9 * 0.85
    expect(sent[1] as number).toBeLessThanOrEqual(budget)
    expect(sent[1] as number).toBeGreaterThan(budget / 2)
  })

  it('throws a transcript overflow once every attempt overflowed', async () => {
    const events = toolRun({ count: 40, chars: 25_000 })
    const sent: number[] = []
    const failure = write({
      events,
      write: async (transcript) => {
        sent.push(transcript.length)
        throw new Error(overflowMessageOf({ got: 189_000, max: 128_000 }))
      },
    })

    await expect(failure).rejects.toBeInstanceOf(TranscriptOverflowError)
    expect(sent).toHaveLength(3)
    expect(sent[1] as number).toBeLessThan(sent[0] as number)
    expect(sent[2] as number).toBeLessThan(sent[1] as number)
  })

  it('rethrows another error at once', async () => {
    const events = toolRun({ count: 2, chars: 100 })
    let calls = 0
    const failure = write({
      events,
      write: async () => {
        calls += 1
        throw new Error('boom')
      },
    })

    await expect(failure).rejects.toThrow('boom')
    expect(calls).toBe(1)
  })

  it('stops between two attempts when the call is aborted', async () => {
    const events = toolRun({ count: 40, chars: 25_000 })
    const controller = new AbortController()
    let calls = 0
    const failure = write({
      events,
      signal: controller.signal,
      write: async () => {
        calls += 1
        controller.abort()
        throw new Error(overflowMessageOf({ got: 189_000, max: 128_000 }))
      },
    })

    await expect(failure).rejects.toThrow('ContextWindowExceededError')
    expect(calls).toBe(1)
  })

  it('halves the transcript when neither the call nor the error names a window', async () => {
    const events = toolRun({ count: 40, chars: 25_000 })
    const sent: number[] = []
    const written = await write({
      events,
      windowTokens: null,
      write: async (transcript) => {
        sent.push(transcript.length)
        if (sent.length === 1) throw new Error('ContextWindowExceededError: too long')
        return 'the brief'
      },
    })

    expect(written.attempts).toBe(2)
    expect(sent[1] as number).toBeLessThanOrEqual((sent[0] as number) / 2)
  })

  it('takes the window from the error when the call has none', async () => {
    const events = toolRun({ count: 40, chars: 25_000 })
    const sent: number[] = []
    const written = await write({
      events,
      windowTokens: null,
      write: async (transcript) => {
        sent.push(transcript.length)
        if (sent.length === 1) {
          throw new Error(
            overflowMessageOf({ got: Math.ceil(transcript.length / 1.9), max: 128_000 }),
          )
        }
        return 'the brief'
      },
    })

    expect(written.attempts).toBe(2)
    const budget = (128_000 - 8_000) * 1.9 * 0.85
    expect(sent[1] as number).toBeLessThanOrEqual(budget)
  })

  it('gives every attempt one deadline', async () => {
    const events = toolRun({ count: 40, chars: 25_000 })
    const signals: AbortSignal[] = []
    const written = await writeWithFittingTranscript({
      events,
      fromSeq: 0,
      throughSeq: events.length,
      windowTokens: 128_000,
      requestCharsOf: (transcript) => transcript.length,
      timeoutMs: 600_000,
      write: async ({ transcript, signal }) => {
        signals.push(signal)
        if (signals.length === 1) throw new Error(overflowMessageOf({ got: 189_000, max: 128_000 }))
        return transcript.length
      },
    })

    expect(written.attempts).toBe(2)
    expect(signals[0]).toBe(signals[1] as AbortSignal)
    expect((signals[0] as AbortSignal).aborted).toBe(false)
  })
})
