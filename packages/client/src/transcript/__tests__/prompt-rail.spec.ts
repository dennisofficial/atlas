import { describe, expect, it } from 'bun:test'

import {
  EPromptStep,
  promptMarksOf,
  promptPreviewOf,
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
  it('keeps only operator messages, as one-line previews', () => {
    const marks = promptMarksOf([
      operator('a', 'first\n\n  line'),
      model('b'),
      operator('c', 'second'),
    ])

    expect(marks).toEqual([
      { key: 'a', preview: 'first line' },
      { key: 'c', preview: 'second' },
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

describe('stepping between marks', () => {
  const marks = promptMarksOf([operator('a', 'one'), operator('b', 'two'), operator('c', 'three')])
  const offsets = [0, 100, 200]

  it('steps to the mark above the view top', () => {
    expect(steppedMarkKey({ marks, offsets, viewTop: 150, step: EPromptStep.Previous })).toBe('b')
    expect(steppedMarkKey({ marks, offsets, viewTop: 100, step: EPromptStep.Previous })).toBe('a')
  })

  it('steps to the mark below the view top', () => {
    expect(steppedMarkKey({ marks, offsets, viewTop: 100, step: EPromptStep.Next })).toBe('c')
  })

  it('stops at either end', () => {
    expect(steppedMarkKey({ marks, offsets, viewTop: 0, step: EPromptStep.Previous })).toBe(
      undefined,
    )
    expect(steppedMarkKey({ marks, offsets, viewTop: 200, step: EPromptStep.Next })).toBe(undefined)
  })
})
