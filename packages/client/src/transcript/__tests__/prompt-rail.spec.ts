import { describe, expect, it } from 'bun:test'

import {
  EPromptStep,
  promptMarksOf,
  promptPreviewOf,
  railFocusOf,
  railPlaceOf,
  railPositionsOf,
  railRowsOf,
  steppedMarkKey,
} from '../prompt-rail'
import { EAuthor, EEntryKind, type TranscriptEntry } from '../transcript-model'

const operator = (key: string, text: string): TranscriptEntry => ({
  kind: EEntryKind.OperatorSaid,
  author: EAuthor.Operator,
  key,
  text,
  said: [text],
  steer: false,
  skills: [],
  files: [],
  attachments: [],
})

const model = (key: string): TranscriptEntry => ({
  kind: EEntryKind.ModelSaid,
  author: EAuthor.Model,
  key,
  text: 'reply',
  streaming: false,
  interrupted: false,
  muted: false,
})

describe('prompt marks', () => {
  it('keeps only operator messages, as one-line previews and their full text', () => {
    const marks = promptMarksOf([
      operator('a', 'first\n\n  line'),
      model('b'),
      operator('c', 'second'),
    ])

    expect(marks).toEqual([
      { key: 'a', seq: 0, preview: 'first line', text: 'first\n\n  line' },
      { key: 'c', seq: 0, preview: 'second', text: 'second' },
    ])
  })

  it('skips an operator message with no text', () => {
    expect(promptMarksOf([operator('a', '  \n ')])).toEqual([])
  })
})

describe('prompt preview', () => {
  it('collapses a multi-line message onto one trimmed line', () => {
    expect(promptPreviewOf('  first\n\n\tline   two  ')).toBe('first line two')
  })

  it('is empty for a message that holds only whitespace', () => {
    expect(promptPreviewOf(' \n\t ')).toBe('')
  })
})

describe('rail positions', () => {
  it('places each mark by its share of the transcript', () => {
    expect(railPositionsOf({ offsets: [0, 50, 100], total: 200 })).toEqual([0, 0.25, 0.5])
  })

  it('clamps marks past the end and handles an empty transcript', () => {
    expect(railPositionsOf({ offsets: [300], total: 200 })).toEqual([1])
    expect(railPositionsOf({ offsets: [0, 10], total: 0 })).toEqual([0, 0])
  })

  it('maps positions onto terminal rows', () => {
    expect(railRowsOf({ positions: [0, 0.5, 1], rows: 11 })).toEqual([0, 5, 10])
  })
})

describe('rail focus', () => {
  const offsets = [0, 100, 1100]

  it('places the reader between two marks by distance', () => {
    expect(railPlaceOf({ offsets, anchor: 0 })).toBe(0)
    expect(railPlaceOf({ offsets, anchor: 600 })).toBe(1.5)
    expect(railPlaceOf({ offsets, anchor: 5000 })).toBe(2)
  })

  it('clamps a reader above the first mark', () => {
    expect(railPlaceOf({ offsets: [200, 400], anchor: 50 })).toBe(0)
  })

  it('brightens the mark the reader is at and fades the ones further away', () => {
    expect(railFocusOf({ offsets, anchor: 100 })).toEqual([1 - 1 / 1.5, 1, 1 - 1 / 1.5])
  })

  it('fades the mark behind and lights the one ahead through a long turn', () => {
    const early = railFocusOf({ offsets, anchor: 200, reach: 1 })
    const late = railFocusOf({ offsets, anchor: 1000, reach: 1 })
    expect(early[1]).toBeGreaterThan(late[1] ?? 0)
    expect(early[2]).toBeLessThan(late[2] ?? 1)
  })
})

describe('stepping between marks', () => {
  const marks = promptMarksOf([operator('a', 'one'), operator('b', 'two'), operator('c', 'three')])
  const offsets = [0, 100, 200]
  const ends = [40, 140, 240]

  it('steps to the mark that ends above the reader anchor', () => {
    expect(steppedMarkKey({ marks, offsets, ends, anchor: 150, step: EPromptStep.Previous })).toBe(
      'b',
    )
    expect(steppedMarkKey({ marks, offsets, ends, anchor: 100, step: EPromptStep.Previous })).toBe(
      'a',
    )
  })

  it('steps back out of the mark the anchor sits inside', () => {
    expect(steppedMarkKey({ marks, offsets, ends, anchor: 120, step: EPromptStep.Previous })).toBe(
      'a',
    )
  })

  it('steps to the mark below the reader anchor', () => {
    expect(steppedMarkKey({ marks, offsets, ends, anchor: 100, step: EPromptStep.Next })).toBe('c')
  })

  it('stops at either end', () => {
    expect(steppedMarkKey({ marks, offsets, ends, anchor: 0, step: EPromptStep.Previous })).toBe(
      undefined,
    )
    expect(steppedMarkKey({ marks, offsets, ends, anchor: 240, step: EPromptStep.Next })).toBe(
      undefined,
    )
  })
})
