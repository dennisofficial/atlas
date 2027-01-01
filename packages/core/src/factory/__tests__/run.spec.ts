import { describe, expect, it } from 'bun:test'

import { ESessionStatus } from '../../record/views/status-types'
import { isFailedFactoryRun } from '../run'

describe('isFailedFactoryRun', () => {
  it('counts a run that never started a session as failed', () => {
    expect(isFailedFactoryRun({ outcome: 'failed', state: null })).toBe(true)
  })

  it('counts a started run whose session failed', () => {
    for (const state of [
      ESessionStatus.Failed,
      ESessionStatus.StartFailed,
      ESessionStatus.SetupFailed,
    ]) {
      expect(isFailedFactoryRun({ outcome: 'started', state })).toBe(true)
    }
  })

  it('leaves a finished, a skipped and an unknown run alone', () => {
    expect(isFailedFactoryRun({ outcome: 'started', state: ESessionStatus.Idle })).toBe(false)
    expect(isFailedFactoryRun({ outcome: 'skipped-busy', state: null })).toBe(false)
    expect(isFailedFactoryRun({ outcome: 'started', state: null })).toBe(false)
  })
})
