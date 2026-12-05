import { EAuthor, EEntryKind, type SandboxWakeEntry } from '@dltech/atlas-client/transcript'
import {
  EPodPowerPhase,
  ESandboxWakeStage,
  ESandboxWakeState,
  podPowerOf,
} from '@dltech/atlas-core'
import { ESandboxStatus } from '@dltech/atlas-protocol'
import { describe, expect, test } from 'bun:test'

import { latestWakeOf, podStartSignalOf, WAKE_RETRY_HINT } from '../pod-start-signal'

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

describe('the pod start line under the waking shimmer', () => {
  test('names the raw Agent37 status while the pod is still stopping', () => {
    const at = '2026-11-30T10:00:00.000Z'
    const power = podPowerOf({
      sandboxStatus: ESandboxStatus.Stopping,
      sandboxStatusAt: at,
      sandboxStatusReason: null,
      parkError: null,
    })
    const signal = podStartSignalOf({
      status: {
        pod: { phase: 'steady', power },
        sandbox: { status: ESandboxStatus.Stopping, at },
      },
      entries: [wakeOf('w1', ESandboxWakeState.Waking)],
      now: Date.parse(at) + 30_000,
      retryHint: WAKE_RETRY_HINT,
    })
    expect(signal.pod.phase).toBe(EPodPowerPhase.Stopping)
    expect(signal.startLine).toBe('Agent37 reports the pod stopping for 30 s.')
  })
})
