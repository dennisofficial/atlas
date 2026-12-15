import { describe, expect, it } from 'bun:test'

import { EContextThreadKind } from '../context-thread-kind'
import { mainThreadKindOf, type RotationSettings, reliefPolicyOf } from '../relief-policy'

const SUB_AGENT = { nudgeAtTokens: 300_000, rotateAtTokens: 500_000 }

const TEAMMATE = { nudgeAtTokens: 200_000, rotateAtTokens: 400_000 }

const MAIN = { nudgeAtTokens: 250_000, rotateAtTokens: 450_000 }

const settings: RotationSettings = {
  autoRotateAtPercent: 85,
  subAgent: SUB_AGENT,
  teammate: TEAMMATE,
  main: MAIN,
}

describe('reliefPolicyOf', () => {
  it('gives a sub-agent the sub-agent thresholds and the percent', () => {
    expect(reliefPolicyOf({ settings, threadKind: EContextThreadKind.SubAgent })).toEqual({
      atPercent: 85,
      tokens: SUB_AGENT,
    })
  })

  it('gives a teammate the teammate thresholds', () => {
    expect(reliefPolicyOf({ settings, threadKind: EContextThreadKind.Teammate })).toEqual({
      atPercent: 85,
      tokens: TEAMMATE,
    })
  })

  it('gives a top-level, spawned or routine main thread the main thresholds', () => {
    for (const threadKind of [
      EContextThreadKind.TopLevel,
      EContextThreadKind.Spawned,
      EContextThreadKind.Routine,
    ]) {
      expect(reliefPolicyOf({ settings, threadKind })).toEqual({
        atPercent: 85,
        tokens: MAIN,
      })
    }
  })

  it('gives a main thread no thresholds when the settings carry none', () => {
    expect(
      reliefPolicyOf({
        settings: { autoRotateAtPercent: 70 },
        threadKind: EContextThreadKind.Spawned,
      }),
    ).toEqual({ atPercent: 70 })
  })

  it('has no thresholds when the settings carry none', () => {
    expect(
      reliefPolicyOf({
        settings: { autoRotateAtPercent: 70 },
        threadKind: EContextThreadKind.SubAgent,
      }),
    ).toEqual({ atPercent: 70 })
  })
})

describe('mainThreadKindOf', () => {
  it('is top-level when the session kind is unknown', () => {
    expect(mainThreadKindOf(settings)).toBe(EContextThreadKind.TopLevel)
  })

  it('is the session kind', () => {
    expect(mainThreadKindOf({ ...settings, sessionKind: EContextThreadKind.Teammate })).toBe(
      EContextThreadKind.Teammate,
    )
  })
})
