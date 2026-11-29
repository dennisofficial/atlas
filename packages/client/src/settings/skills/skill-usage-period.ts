import { ESkillUsagePeriod } from '@dltech/atlas-wire/web'

export const SKILL_USAGE_PERIOD_OPTIONS: readonly { value: ESkillUsagePeriod; label: string }[] = [
  { value: ESkillUsagePeriod.Week, label: '7 days' },
  { value: ESkillUsagePeriod.Month, label: '30 days' },
  { value: ESkillUsagePeriod.All, label: 'All time' },
]

export const skillUsagePeriodOf = (value: string): ESkillUsagePeriod | undefined =>
  SKILL_USAGE_PERIOD_OPTIONS.find((option) => option.value === value)?.value
