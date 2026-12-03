import { describe, expect, it } from 'bun:test'

import { EMPTY_PROMPT_FOLD, type PromptMark, type PromptMarkFold } from '@dltech/atlas-core'

import type { PromptMarksRead } from '@dltech/atlas-control'
import { createPromptMarksReader } from '../prompt-cache'

const markOf = (seq: number): PromptMark => ({
  key: `event-${seq}`,
  seq,
  preview: `p${seq}`,
  text: `p${seq}`,
})

const foldOf = (marks: readonly PromptMark[]): PromptMarkFold => ({
  ...EMPTY_PROMPT_FOLD,
  marks,
})

const readOf = (args: { marks: readonly PromptMark[]; throughSeq: number }): PromptMarksRead => ({
  fold: foldOf(args.marks),
  throughSeq: args.throughSeq,
})

const readerOf = (answers: readonly (PromptMarksRead | Error)[]) => {
  const calls: { afterSeq: number; held: PromptMarkFold | undefined }[] = []
  const queue = [...answers]
  const reader = createPromptMarksReader({
    plane: {
      readPrompts: async (input) => {
        calls.push({ afterSeq: input.afterSeq, held: input.held })
        const answer = queue.shift()
        if (answer === undefined) throw new Error('unexpected read')
        if (answer instanceof Error) throw answer
        return answer
      },
    },
  })
  return { calls, reader }
}

describe('prompt marks reader', () => {
  it('returns the held marks without reading when the head has not moved', async () => {
    const { calls, reader } = readerOf([readOf({ marks: [markOf(1)], throughSeq: 3 })])
    expect(await reader.of({ sessionId: 's', threadId: 'thread-1', throughSeq: 3 })).toEqual([
      markOf(1),
    ])
    expect(await reader.of({ sessionId: 's', threadId: 'thread-1', throughSeq: 3 })).toEqual([
      markOf(1),
    ])
    expect(calls).toHaveLength(1)
  })

  it('keeps the last good cursor and marks when a read fails, and reads past them on retry', async () => {
    const { calls, reader } = readerOf([
      readOf({ marks: [markOf(1)], throughSeq: 3 }),
      new Error('down'),
      readOf({ marks: [markOf(1), markOf(7)], throughSeq: 8 }),
    ])
    expect(await reader.of({ sessionId: 's', threadId: 'thread-1', throughSeq: 3 })).toEqual([
      markOf(1),
    ])
    await expect(
      reader.of({ sessionId: 's', threadId: 'thread-1', throughSeq: 8 }),
    ).rejects.toThrow('down')
    expect(await reader.of({ sessionId: 's', threadId: 'thread-1', throughSeq: 8 })).toEqual([
      markOf(1),
      markOf(7),
    ])
    expect(calls[2]).toEqual({ afterSeq: 3, held: foldOf([markOf(1)]) })
  })

  it('starts over after a forget', async () => {
    const { calls, reader } = readerOf([
      readOf({ marks: [markOf(1)], throughSeq: 3 }),
      readOf({ marks: [markOf(1)], throughSeq: 3 }),
    ])
    await reader.of({ sessionId: 's', threadId: 'thread-1', throughSeq: 3 })
    reader.forget('s')
    await reader.of({ sessionId: 's', threadId: 'thread-1', throughSeq: 3 })
    expect(calls[1]).toEqual({ afterSeq: 0, held: undefined })
  })

  it('drops the held marks when the thread changes', async () => {
    const { calls, reader } = readerOf([
      readOf({ marks: [markOf(1)], throughSeq: 3 }),
      readOf({ marks: [markOf(1)], throughSeq: 4 }),
    ])
    await reader.of({ sessionId: 's', threadId: 'thread-1', throughSeq: 3 })
    await reader.of({ sessionId: 's', threadId: 'thread-2', throughSeq: 4 })
    expect(calls[1]).toEqual({ afterSeq: 0, held: undefined })
  })
})
