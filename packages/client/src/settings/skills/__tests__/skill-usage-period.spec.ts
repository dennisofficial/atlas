import { describe, expect, it } from 'bun:test'
import { DEFAULT_SKILL_USAGE_PERIOD, ESkillUsagePeriod } from '@dltech/atlas-wire/web'

import { SKILL_USAGE_PERIOD_OPTIONS, skillUsagePeriodOf } from '../skill-usage-period'

describe('skill usage period options', () => {
  it('lists every period once with its label', () => {
    expect(SKILL_USAGE_PERIOD_OPTIONS).toEqual([
      { value: ESkillUsagePeriod.Week, label: '7 days' },
      { value: ESkillUsagePeriod.Month, label: '30 days' },
      { value: ESkillUsagePeriod.All, label: 'All time' },
    ])
    expect(SKILL_USAGE_PERIOD_OPTIONS.map((option) => option.value)).toContain(
      DEFAULT_SKILL_USAGE_PERIOD,
    )
  })

  it('narrows a string to a period and rejects unknown values', () => {
    expect(skillUsagePeriodOf('all')).toBe(ESkillUsagePeriod.All)
    expect(skillUsagePeriodOf('90d')).toBeUndefined()
  })
})
