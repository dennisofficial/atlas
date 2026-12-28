import { describe, expect, it } from 'bun:test'

import { EContextThreadKind, ESettingId } from '@dltech/atlas-core'

import { rotationConfigOf, type RotationSessionRow } from '../rotation-config'
import { setting } from './model-config.fixture'

const TOP_LEVEL: RotationSessionRow = { spawnedBySessionId: null, nested: false, routineId: null }

const settingsOf = (values: Record<string, unknown>): ReadonlyMap<string, string> =>
  new Map(Object.entries(values).map(([key, value]) => [key, setting(value)]))

describe('rotationConfigOf', () => {
  it('falls back to the registry values in tokens', () => {
    expect(rotationConfigOf({ settings: new Map(), session: TOP_LEVEL })).toEqual({
      autoRotateAtPercent: 85,
      autoRotateEnabled: false,
      summary: { enabled: true, atTokens: 400_000 },
      sessionKind: EContextThreadKind.TopLevel,
      subAgent: { nudgeAtTokens: 300_000, rotateAtTokens: 500_000 },
      teammate: { nudgeAtTokens: 300_000, rotateAtTokens: 500_000 },
      main: { nudgeAtTokens: 300_000, rotateAtTokens: 500_000 },
    })
  })

  it('reads the two toggles and the summary size', () => {
    const config = rotationConfigOf({
      settings: settingsOf({
        [ESettingId.AutoRotateEnabled]: true,
        [ESettingId.AutoSummary]: false,
        [ESettingId.SummaryAt]: 250,
      }),
      session: TOP_LEVEL,
    })

    expect(config.autoRotateEnabled).toBe(true)
    expect(config.summary).toEqual({ enabled: false, atTokens: 250_000 })
  })

  it('reads stored thresholds in thousands of tokens and keeps zero as off', () => {
    const config = rotationConfigOf({
      settings: settingsOf({
        [ESettingId.AutoRotate]: 70,
        [ESettingId.SubAgentNudgeAt]: 150,
        [ESettingId.SubAgentRotateAt]: 0,
        [ESettingId.TeammateNudgeAt]: 0,
        [ESettingId.TeammateRotateAt]: 800,
        [ESettingId.MainNudgeAt]: 150,
        [ESettingId.MainRotateAt]: 0,
      }),
      session: TOP_LEVEL,
    })

    expect(config.autoRotateAtPercent).toBe(70)
    expect(config.subAgent).toEqual({ nudgeAtTokens: 150_000, rotateAtTokens: 0 })
    expect(config.teammate).toEqual({ nudgeAtTokens: 0, rotateAtTokens: 800_000 })
    expect(config.main).toEqual({ nudgeAtTokens: 150_000, rotateAtTokens: 0 })
  })

  it('keeps the three threshold pairs apart', () => {
    const config = rotationConfigOf({
      settings: settingsOf({
        [ESettingId.SubAgentNudgeAt]: 100,
        [ESettingId.SubAgentRotateAt]: 200,
        [ESettingId.TeammateNudgeAt]: 300,
        [ESettingId.TeammateRotateAt]: 400,
        [ESettingId.MainNudgeAt]: 500,
        [ESettingId.MainRotateAt]: 600,
      }),
      session: TOP_LEVEL,
    })

    expect(config.subAgent).toEqual({ nudgeAtTokens: 100_000, rotateAtTokens: 200_000 })
    expect(config.teammate).toEqual({ nudgeAtTokens: 300_000, rotateAtTokens: 400_000 })
    expect(config.main).toEqual({ nudgeAtTokens: 500_000, rotateAtTokens: 600_000 })
  })

  it('falls back when a stored value is not a number', () => {
    const config = rotationConfigOf({
      settings: settingsOf({ [ESettingId.SubAgentNudgeAt]: 'lots' }),
      session: TOP_LEVEL,
    })

    expect(config.subAgent?.nudgeAtTokens).toBe(300_000)
  })

  it.each([
    [{ spawnedBySessionId: null, nested: false, routineId: null }, EContextThreadKind.TopLevel],
    [{ spawnedBySessionId: 'ses_1', nested: true, routineId: null }, EContextThreadKind.Teammate],
    [{ spawnedBySessionId: 'ses_1', nested: false, routineId: null }, EContextThreadKind.Spawned],
    [{ spawnedBySessionId: null, nested: true, routineId: 'rtn_1' }, EContextThreadKind.Routine],
  ])('names the session kind of %o', (session, kind) => {
    expect(rotationConfigOf({ settings: new Map(), session }).sessionKind).toBe(kind)
  })
})
