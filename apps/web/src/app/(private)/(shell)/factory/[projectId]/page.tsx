import { Suspense } from 'react'
import { FactoryProjectRoute } from '@/features/factory/factory-project-route'

export default function Page() {
  return (
    <Suspense>
      <FactoryProjectRoute />
    </Suspense>
  )
}
