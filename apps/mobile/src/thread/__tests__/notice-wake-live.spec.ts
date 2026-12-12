import { describe, expect, it } from 'bun:test'

import {
  EAuthor,
  EEntryKind,
  type SandboxWakeEntry,
  type TranscriptEntry,
} from '@dltech/atlas-client/transcript'
import { ESandboxWakeStage, ESandboxWakeState } from '@dltech/atlas-core'

import { ENoticeTone, noticeFieldsOf } from '../notice-fields'
import { noticeRowOf } from '../notice-rows'
import { ERowKind } from '../rows'

const START_MS = Date.parse('2026-11-30T10:00:00.000Z')

const wakeOf = (extra: Partial<SandboxWakeEntry> = {}): SandboxWakeEntry => ({
  kind: EEntryKind.SandboxWake,
  author: EAuthor.Model,
  key: 'w1',
  text: 'Waking sandbox…',
  state: ESandboxWakeState.Waking,
  provider: 'agent37',
  startedAt: '2026-11-30T10:00:00.000Z',
  stage: ESandboxWakeStage.Wake,
  sleptForMs: undefined,
  durationMs: undefined,
  reason: undefined,
  report: undefined,
  failure: undefined,
  sandboxReason: undefined,
  ...extra,
})

const rowOf = (entry: TranscriptEntry) => noticeRowOf({ entry, at: entry.key, latest: true })

describe('the waking sandbox notice', () => {
  it('hands the row the waking entry so the phone can tick its label', () => {
    const row = rowOf(wakeOf())

    expect(row?.kind).toBe(ERowKind.Notice)
    expect(row?.wakeWaiting).toMatchObject({ latest: true, entry: { key: 'w1' } })
    expect(row?.title).toBe('Waking sandbox…')
    expect(row?.working).toBe(true)
  })

  it('labels the same entry with the wait once the clock moves', () => {
    const row = rowOf(wakeOf())
    const waiting = row?.wakeWaiting
    if (waiting === undefined) throw new Error('expected a waking row')

    const later = noticeFieldsOf({
      entry: waiting.entry,
      now: START_MS + 12_000,
      pod: waiting.pod,
      latest: waiting.latest,
    })

    expect(later).toEqual({
      title: 'Waking sandbox… 12 s',
      body: 'Agent37 reports the pod starting for 12 s.',
      tone: ENoticeTone.Quiet,
      working: true,
    })
  })

  it('leaves a settled wake without a live label', () => {
    const row = rowOf(
      wakeOf({ state: ESandboxWakeState.Ready, text: 'Woke sandbox in 4.2 s', durationMs: 4_200 }),
    )

    expect(row?.wakeWaiting).toBeUndefined()
    expect(row?.title).toBe('Woke sandbox in 4.2 s')
  })
})
