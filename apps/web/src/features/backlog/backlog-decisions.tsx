'use client'

import { useRouter } from 'next/navigation'

import { BacklogDecision } from './backlog-decision'
import { backlogHrefOf } from './backlog-href'
import { useBacklogDecisions } from './data/backlog-api'

export function BacklogDecisions() {
  const router = useRouter()
  const items = useBacklogDecisions().data?.items ?? []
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
