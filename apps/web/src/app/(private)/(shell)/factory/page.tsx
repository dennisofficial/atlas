import { Suspense } from 'react'
import { FactoryOverviewRoute } from '@/features/factory/factory-overview-route'

export default function Page() {
  return (
    <Suspense>
      <FactoryOverviewRoute />
    </Suspense>
  )
}
