import { Suspense } from 'react'

import { ArchivedSessionsView } from '@/features/projects/archived-sessions-view'

export default function ProjectArchivedPage() {
  return (
    <Suspense>
      <ArchivedSessionsView />
    </Suspense>
  )
}
