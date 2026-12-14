import { describe, expect, it } from 'bun:test'

import { ETurnClosing, ETurnPart, type FoldCall, type TurnPart } from '../turn-fold'
import {
  MAX_HOUSEKEEPING_TOOLS,
  isShortInterimNarration,
  isThinReply,
  looksLikeInterimNarration,
  retainedReplyIndexes,
} from '../turn-fold-replies'

const long = (length: number, seed = 'x'): string => seed.repeat(length)

const work = (calls: FoldCall[] = []): TurnPart => ({
  kind: ETurnPart.Work,
  stopped: false,
  unsettled: false,
  edits: [],
  calls,
})

const message = (text: string): TurnPart => ({
  kind: ETurnPart.Message,
  text,
  streaming: false,
  stopped: false,
})

const images = (): TurnPart => ({ kind: ETurnPart.Images })

const retained = (args: {
  body: TurnPart[]
  closing: ETurnClosing
  answer?: TurnPart
  stopped?: boolean
}): number[] =>
  retainedReplyIndexes({
    body: args.body,
    closing: args.closing,
    answer: args.answer,
    stopped: args.stopped ?? false,
  })

describe('looksLikeInterimNarration', () => {
  it('recognises a plan to act as interim narration', () => {
    expect(looksLikeInterimNarration('Let me check the tests')).toBe(true)
    expect(looksLikeInterimNarration("I'm reading the transcript now")).toBe(true)
  })

  it('does not treat a summary opener as interim narration', () => {
    expect(looksLikeInterimNarration('Let me summarize the change')).toBe(false)
  })

  it('does not treat an answer as interim narration', () => {
    expect(looksLikeInterimNarration('The tests pass.')).toBe(false)
  })
})

describe('isShortInterimNarration', () => {
  it('is true for a short single-line narration', () => {
    expect(isShortInterimNarration('Let me check the tests')).toBe(true)
  })

  it('is false past 320 characters', () => {
    expect(isShortInterimNarration(`Let me check ${long(320)}`)).toBe(false)
  })

  it('is false when it has a blank line', () => {
    expect(isShortInterimNarration('Let me check\n\nthe tests')).toBe(false)
  })

  it('is false when it holds rich structure', () => {
    expect(isShortInterimNarration('Let me check\n\n```\nbun test\n```')).toBe(false)
    expect(isShortInterimNarration('## Let me check the tests')).toBe(false)
  })

  it('is false when it holds a list item', () => {
    expect(isShortInterimNarration('Let me check\n- the tests')).toBe(false)
  })
})

describe('isThinReply', () => {
  it('is true for a short plain reply', () => {
    expect(isThinReply('All done.')).toBe(true)
  })

  it('is false past 260 characters', () => {
    expect(isThinReply(long(261))).toBe(false)
  })

  it('is false when it holds rich structure', () => {
    expect(isThinReply('## Done')).toBe(false)
  })

  it('is false with two list items', () => {
    expect(isThinReply('- one\n- two')).toBe(false)
  })

  it('is true with one list item', () => {
    expect(isThinReply('- one')).toBe(true)
  })
})

describe('retainedReplyIndexes after a request', () => {
  it('retains the last message of the body when only work follows it', () => {
    const body = [work(), message('ok'), work(), work()]

    expect(retained({ body, closing: ETurnClosing.Request })).toEqual([1])
  })

  it('keeps a short message after a request', () => {
    const body = [work(), message('a'), work()]

    expect(retained({ body, closing: ETurnClosing.Request })).toEqual([1])
  })

  it('does not retain a message that something other than work follows', () => {
    const body = [work(), message('ok'), { kind: ETurnPart.Images } as TurnPart]

    expect(retained({ body, closing: ETurnClosing.Request })).toEqual([])
  })

  it('does not retain anything when no message is in the body', () => {
    expect(retained({ body: [work()], closing: ETurnClosing.Request })).toEqual([])
  })
})

describe('retainedReplyIndexes after a steer', () => {
  it('retains a substantial message when only work follows it', () => {
    const body = [work(), message(long(130)), work()]

    expect(retained({ body, closing: ETurnClosing.Steer })).toEqual([1])
  })

  it('does not retain a short message', () => {
    const body = [work(), message('ok'), work()]

    expect(retained({ body, closing: ETurnClosing.Steer })).toEqual([])
  })

  it('does not retain interim narration even when it is long', () => {
    const narration = `Let me check ${long(130)}`
    const body = [work(), message(narration), work()]

    expect(retained({ body, closing: ETurnClosing.Steer })).toEqual([])
  })
})

describe('retainedReplyIndexes sign-off after a thin answer', () => {
  const answer = message('Done.')

  it('retains a long message that outweighs the answer', () => {
    const body = [work(), message(long(200)), work()]

    expect(retained({ body, closing: ETurnClosing.End, answer })).toEqual([1])
  })

  it('does not retain a message shorter than the answer times 1.5', () => {
    const longAnswer = message(long(200))
    const body = [work(), message(long(200)), work()]

    expect(retained({ body, closing: ETurnClosing.End, answer: longAnswer })).toEqual([])
  })

  it('skips short messages on the way back', () => {
    const body = [work(), message(long(200)), message('tiny'), work()]

    expect(retained({ body, closing: ETurnClosing.End, answer })).toEqual([1])
  })

  it('skips work parts that made no calls', () => {
    const body = [work(), message(long(200)), work(), work()]

    expect(retained({ body, closing: ETurnClosing.End, answer })).toEqual([1])
  })

  it('skips housekeeping work while the count stays small', () => {
    const housekeeping = work([
      { name: 'task_write', failed: false },
      { name: 'memory', failed: false },
    ])
    const body = [work(), message(long(200)), housekeeping, work()]

    expect(retained({ body, closing: ETurnClosing.End, answer })).toEqual([1])
  })

  it('stops at housekeeping work past the limit', () => {
    const housekeeping = work(
      Array.from({ length: MAX_HOUSEKEEPING_TOOLS + 1 }, () => ({
        name: 'task_write',
        failed: false,
      })),
    )
    const body = [work(), message(long(200)), housekeeping, work()]

    expect(retained({ body, closing: ETurnClosing.End, answer })).toEqual([])
  })

  it('stops at a work part that is not housekeeping', () => {
    const body = [work(), message(long(200)), work([{ name: 'bash', failed: false }]), work()]

    expect(retained({ body, closing: ETurnClosing.End, answer })).toEqual([])
  })

  it('stops at an images part', () => {
    const body = [message(long(200)), images(), work()]

    expect(retained({ body, closing: ETurnClosing.End, answer })).toEqual([])
  })

  it('retains nothing when the answer is not thin', () => {
    const body = [work(), message(long(200)), work()]

    expect(retained({ body, closing: ETurnClosing.End, answer: message(long(300)) })).toEqual([])
  })

  it('retains nothing when the turn stopped', () => {
    const body = [work(), message(long(200)), work()]

    expect(retained({ body, closing: ETurnClosing.End, answer, stopped: true })).toEqual([])
  })
})
