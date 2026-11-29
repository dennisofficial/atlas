'use client'

import { useQueries } from '@tanstack/react-query'
import { skillUsageKeyOf } from '@dltech/atlas-client/settings'
import {
  DEFAULT_SKILL_USAGE_PERIOD,
  type ESkillUsagePeriod,
  type SkillScopeInput,
} from '@dltech/atlas-wire/web'
import { listSkillUsage } from './skills-api'

export function useSkillUsage({
  targets,
  period = DEFAULT_SKILL_USAGE_PERIOD,
}: {
  targets: readonly SkillScopeInput[]
  period?: ESkillUsagePeriod
}) {
  const unique = [...new Map(targets.map((target) => [skillUsageKeyOf(target), target])).values()]
  const queries = useQueries({
    queries: unique.map((target) => ({
      queryKey: [skillUsageKeyOf(target), period],
      queryFn: () => listSkillUsage({ target, period }),
      retry: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    })),
  })
  return new Map(unique.map((target, index) => [skillUsageKeyOf(target), queries[index]?.data]))
}
