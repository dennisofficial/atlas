import { Suspense } from 'react'

import { BacklogView } from '@/features/backlog/backlog-view'

export default function ProjectBacklogPage() {
  return (
    <Suspense>
      <BacklogView />
    </Suspense>
  )
}
