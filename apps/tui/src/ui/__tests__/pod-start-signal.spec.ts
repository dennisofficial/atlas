import { EAuthor, EEntryKind, type SandboxWakeEntry } from '@dltech/atlas-client/transcript'
import { ESandboxWakeStage, ESandboxWakeState } from '@dltech/atlas-core'
import { describe, expect, test } from 'bun:test'

import { latestWakeOf } from '../pod-start-signal'

const wakeOf = (key: string, state: ESandboxWakeState): SandboxWakeEntry => ({
  kind: EEntryKind.SandboxWake,
  author: EAuthor.Model,
  key,
  text: 'Waking sandbox…',
  state,
  provider: 'agent37',
  startedAt: '2026-11-30T10:00:00.000Z',
  stage: ESandboxWakeStage.Wake,
  sleptForMs: undefined,
  durationMs: undefined,
  reason: undefined,
  report: undefined,
  failure: undefined,
  sandboxReason: undefined,
})

describe('the newest wake in a transcript', () => {
  test('is the last wake the record carries, not the first', () => {
    const entries = [wakeOf('w1', ESandboxWakeState.Ready), wakeOf('w2', ESandboxWakeState.Waking)]
    expect(latestWakeOf(entries)?.key).toBe('w2')
  })

  test('is absent when the transcript holds no wake', () => {
    expect(latestWakeOf([])).toBeUndefined()
  })
})
