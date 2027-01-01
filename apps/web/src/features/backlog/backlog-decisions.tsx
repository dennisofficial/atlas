'use client'

import { useRouter } from 'next/navigation'

import { LoadFailed } from '@/features/settings/data/shared/query-gate'
import { EQueryState } from '@/lib/use-cloud-query'

import { BacklogDecision } from './backlog-decision'
import { backlogHrefOf } from './backlog-href'
import { useBacklogDecisions } from './data/backlog-api'

export function BacklogDecisions() {
  const router = useRouter()
  const query = useBacklogDecisions()
  if (query.state === EQueryState.Failed) {
    return (
      <LoadFailed
        label="the questions that wait for you"
        message={query.error.message}
        onRetry={query.reload}
      />
    )
  }
  const items = query.data?.items ?? []
  if (items.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-medium">Needs your decision</h2>
      <div className="flex flex-col gap-3">
        {items.map((item) => (
          <BacklogDecision
            key={`${item.projectId}:${item.number}:${item.decision?.askedAt}`}
            item={item}
            context={item.projectName}
            onOpenItem={() =>
              router.push(backlogHrefOf({ projectId: item.projectId, number: item.number }))
            }
          />
        ))}
      </div>
    </section>
  )
}
