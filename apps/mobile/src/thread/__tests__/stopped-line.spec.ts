import { describe, expect, it } from 'bun:test'

import { EEntryKind, workSummaryOf } from '@dltech/atlas-client/transcript'
import { EResumePoint, type ResumePoint } from '@dltech/atlas-core'

import {
  EMessageAuthor,
  ERowKind,
  type MessageRow,
  type ThreadRow,
  type WorkItem,
  type WorkRow,
} from '../rows'
import { isStoppedRow, resumeRowIdOf } from '../stopped-line'
import { stepsOf } from '../work-rows'

const message = (id: string, stopped: boolean): MessageRow => ({
  kind: ERowKind.Message,
  id,
  author: EMessageAuthor.Atlas,
  at: undefined,
  text: 'partial',
  streaming: false,
  steer: false,
  attachments: [],
  ...(stopped ? { stopped: true as const } : {}),
})

const thought = (id: string, stopped: boolean): WorkItem => ({
  kind: EEntryKind.ModelThought,
  id,
  text: 'thinking',
  streaming: false,
  stopped,
})

const work = (id: string, items: readonly WorkItem[]): WorkRow => ({
  kind: ERowKind.Work,
  id,
  items,
  summary: workSummaryOf(stepsOf(items)),
  running: false,
  durationMs: undefined,
  startedAt: undefined,
  endedAt: undefined,
})

const clean: ResumePoint = { kind: EResumePoint.Clean, discard: null }
const blocked: ResumePoint = { kind: EResumePoint.NotResumable, because: 'A message follows' }

describe('isStoppedRow', () => {
  it('marks a stopped message and a work row that ends on a stopped thought', () => {
    expect(isStoppedRow(message('m1', true))).toBe(true)
    expect(isStoppedRow(work('w1', [thought('t1', true)]))).toBe(true)
  })

  it('leaves a settled message and a settled work row unmarked', () => {
    expect(isStoppedRow(message('m1', false))).toBe(false)
    expect(isStoppedRow(work('w1', [thought('t1', false)]))).toBe(false)
  })
})

describe('resumeRowIdOf', () => {
  it('offers resume on the last stopped row', () => {
    const rows: ThreadRow[] = [
      message('m1', true),
      message('m2', false),
      work('w1', [thought('t1', true)]),
    ]
    expect(resumeRowIdOf({ rows, point: clean })).toBe('w1')
  })

  it('offers nothing when the turn is not resumable', () => {
    expect(resumeRowIdOf({ rows: [message('m1', true)], point: blocked })).toBeNull()
  })

  it('offers nothing when no row is stopped', () => {
    expect(resumeRowIdOf({ rows: [message('m1', false)], point: clean })).toBeNull()
  })
})
