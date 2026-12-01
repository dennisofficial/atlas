import type { SandboxCompute, SpendTally } from '@dltech/atlas-core'
import { usageSummaryOf } from '@dltech/atlas-session-details'

import { DetailsSection } from '../primitives/details-section'
import { DetailsStat, DetailsStats } from '../primitives/details-stat'
import { useNowEvery } from '../primitives/use-now-every'
import { usageStatsOf, usageTickOf } from './usage-model'
import { useSessionStartedAt } from './use-session-started-at'

export const UsageSection = ({
  sessionId,
  spend,
  compute,
}: {
  sessionId: string
  spend: SpendTally | null
  compute: SandboxCompute | undefined
}) => {
  const startedAt = useSessionStartedAt(sessionId)
  const tick = usageTickOf({ compute, startedAt })
  const now = useNowEvery(tick)
  const summary = usageSummaryOf({ spend, compute, startedAt, now })
  if (summary === null) return null
  return (
    <DetailsSection title="Usage">
      <DetailsStats>
        {usageStatsOf(summary).map((stat) => (
          <DetailsStat key={stat.label} label={stat.label} value={stat.value} />
        ))}
      </DetailsStats>
    </DetailsSection>
  )
}
