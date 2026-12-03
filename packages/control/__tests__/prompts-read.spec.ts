import { beforeEach, describe, expect, it } from 'bun:test'

import {
  ECompactionAnchor,
  EFinishReason,
  EMessageOrigin,
  visiblePromptMarks,
  type PromptMarkFold,
  type RecordEventBody,
} from '@dltech/atlas-core'

import type { PromptMarksRead } from '../src/prompts-read'
import { InMemoryControlStore } from '../src/testing/memory'
import {
  appendBodies,
  makeHarness,
  said,
  seedGranted,
  SESSION,
  THREAD,
  type Harness,
} from '../src/testing/conformance/support'

const ASSISTANT: RecordEventBody = {
  type: 'assistant-said',
  parts: [],
  finish: EFinishReason.Stop,
}

const marksOf = (read: PromptMarksRead) => visiblePromptMarks(read.fold)

describe('readPrompts', () => {
  let harness: Harness
  let epoch: number

  beforeEach(async () => {
    harness = makeHarness(new InMemoryControlStore())
    epoch = await seedGranted(harness)
  })

  const read = (input: { afterSeq?: number; held?: PromptMarkFold } = {}) =>
    harness.plane.readPrompts({
      sessionId: SESSION,
      threadId: THREAD,
      afterSeq: input.afterSeq ?? 0,
      ...(input.held === undefined ? {} : { held: input.held }),
    })

  it('returns every operator message of the thread with its seq and preview', async () => {
    await appendBodies({ harness, epoch, bodies: [said('one'), ASSISTANT, said('two')] })
    const read1 = await read()
    expect(marksOf(read1).map((mark) => [mark.seq, mark.preview])).toEqual([
      [1, 'one'],
      [3, 'two'],
    ])
    expect(read1.throughSeq).toBe(3)
  })

  it('reads only what arrived after the cursor and appends it to the fold it is handed', async () => {
    await appendBodies({ harness, epoch, bodies: [said('one')] })
    const first = await read()
    await appendBodies({ harness, epoch, bodies: [ASSISTANT, said('two')] })
    const second = await read({ afterSeq: first.throughSeq, held: first.fold })
    expect(marksOf(second).map((mark) => mark.preview)).toEqual(['one', 'two'])
  })

  it('drops the marks a rewind hides', async () => {
    await appendBodies({
      harness,
      epoch,
      bodies: [said('one'), said('two'), { type: 'history-rewound', toSeq: 1 }],
    })
    expect(marksOf(await read()).map((mark) => mark.preview)).toEqual(['one'])
  })

  it('drops the marks a summary hides', async () => {
    await appendBodies({
      harness,
      epoch,
      bodies: [
        said('one'),
        said('two'),
        {
          type: 'history-summarised',
          fromSeq: 1,
          throughSeq: 2,
          anchor: ECompactionAnchor.Prefix,
          summary: 'both',
        },
      ],
    })
    expect(marksOf(await read())).toEqual([])
  })

  it('restores the marks a summary hid when a later rewind undoes the summary', async () => {
    await appendBodies({
      harness,
      epoch,
      bodies: [
        said('one'),
        said('two'),
        said('three'),
        {
          type: 'history-summarised',
          fromSeq: 1,
          throughSeq: 2,
          anchor: ECompactionAnchor.Prefix,
          summary: 'both',
        },
        { type: 'history-rewound', toSeq: 3 },
      ],
    })
    expect(marksOf(await read()).map((mark) => mark.preview)).toEqual(['one', 'two', 'three'])
  })

  it('leaves out what another agent said', async () => {
    await appendBodies({
      harness,
      epoch,
      bodies: [{ type: 'user-said', text: 'peer', via: EMessageOrigin.PeerAgent }, said('mine')],
    })
    expect(marksOf(await read()).map((mark) => mark.preview)).toEqual(['mine'])
  })
})
