import { Suspense } from 'react'
import { FactoryJobRoute } from '@/features/factory/factory-job-route'

export default function Page() {
  return (
    <Suspense>
      <FactoryJobRoute />
    </Suspense>
  )
}
