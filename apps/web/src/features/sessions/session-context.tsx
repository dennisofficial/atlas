'use client'

import type { SpendTally } from '@dltech/atlas-core'
import { tokenStatsOf, type SessionContextModel } from '@dltech/atlas-session-details'
import { Context } from '@dltech/atlas-ui/ai/context'
import { formatUsd } from '@dltech/atlas-core'

import { Stat, Tokens } from '@/features/threads/panel/details/spend-stats'

import { contextRingReadingOf } from './context-ring-tone'
import { useContextToneThresholds } from './use-context-tone-thresholds'

export function SessionContext({
  context,
  spend,
}: {
  context: SessionContextModel | null
  spend: SpendTally | null
}) {
  const thresholds = useContextToneThresholds()
  if (context === null) return null
  const { tone, caption } = contextRingReadingOf({
    used: context.used,
    window: context.limit,
    thresholds,
  })
  const stats = spend === null ? null : tokenStatsOf(spend)
  const cost = spend?.costUsd ?? null
  return (
    <Context
      used={context.used}
      limit={context.limit}
      tone={tone}
      caption={caption}
      breakdown={[...context.breakdown]}
    >
      {cost === null && stats === null ? null : (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs leading-4 text-muted-foreground">
          {cost === null ? null : <Stat value={formatUsd(cost)} unit="spent" />}
          {stats === null ? null : <Tokens stats={stats} />}
          {stats?.cached == null ? null : <Stat value={stats.cached} unit="cached" />}
        </p>
      )}
    </Context>
  )
}
