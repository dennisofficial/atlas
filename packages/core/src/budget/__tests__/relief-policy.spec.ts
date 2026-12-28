import { describe, expect, it } from 'bun:test'

import { EContextThreadKind } from '../context-thread-kind'
import {
  mainThreadKindOf,
  rotatesAutomatically,
  type RotationSettings,
  reliefPolicyOf,
} from '../relief-policy'

const SUB_AGENT = { nudgeAtTokens: 300_000, rotateAtTokens: 500_000 }

const TEAMMATE = { nudgeAtTokens: 200_000, rotateAtTokens: 400_000 }

const MAIN = { nudgeAtTokens: 250_000, rotateAtTokens: 450_000 }

const settings: RotationSettings = {
  autoRotateAtPercent: 85,
  autoRotateEnabled: true,
  subAgent: SUB_AGENT,
  teammate: TEAMMATE,
  main: MAIN,
}

describe('reliefPolicyOf', () => {
  it('gives a sub-agent the sub-agent thresholds and the percent', () => {
    expect(reliefPolicyOf({ settings, threadKind: EContextThreadKind.SubAgent })).toEqual({
      atPercent: 85,
      rotateEnabled: true,
      tokens: SUB_AGENT,
    })
  })

  it('gives a teammate the teammate thresholds', () => {
    expect(reliefPolicyOf({ settings, threadKind: EContextThreadKind.Teammate })).toEqual({
      atPercent: 85,
      rotateEnabled: true,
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
        rotateEnabled: true,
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
    ).toEqual({ atPercent: 70, rotateEnabled: true })
  })

  it('has no thresholds when the settings carry none', () => {
    expect(
      reliefPolicyOf({
        settings: { autoRotateAtPercent: 70 },
        threadKind: EContextThreadKind.SubAgent,
      }),
    ).toEqual({ atPercent: 70, rotateEnabled: true })
  })

  it('turns rotation off for a main thread when the toggle is off', () => {
    const off = { ...settings, autoRotateEnabled: false }

    expect(reliefPolicyOf({ settings: off, threadKind: EContextThreadKind.TopLevel })).toEqual({
      atPercent: 85,
      rotateEnabled: false,
      tokens: MAIN,
    })
  })

  it('keeps a sub-agent rotating whatever the toggle says', () => {
    const off = { ...settings, autoRotateEnabled: false }

    expect(
      reliefPolicyOf({ settings: off, threadKind: EContextThreadKind.SubAgent }),
    ).toMatchObject({
      rotateEnabled: true,
    })
  })
})

describe('rotatesAutomatically', () => {
  it('is on for a main thread only when the toggle is on', () => {
    expect(rotatesAutomatically({ settings, threadKind: EContextThreadKind.TopLevel })).toBe(true)
    expect(
      rotatesAutomatically({
        settings: { autoRotateAtPercent: 85 },
        threadKind: EContextThreadKind.TopLevel,
      }),
    ).toBe(true)
    expect(
      rotatesAutomatically({
        settings: { autoRotateAtPercent: 85, autoRotateEnabled: false },
        threadKind: EContextThreadKind.Routine,
      }),
    ).toBe(false)
  })

  it('is always on for a sub-agent', () => {
    expect(
      rotatesAutomatically({
        settings: { autoRotateAtPercent: 85, autoRotateEnabled: false },
        threadKind: EContextThreadKind.SubAgent,
      }),
    ).toBe(true)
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
