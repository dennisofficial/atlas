import { Suspense } from 'react'
import { FactoryPage } from '@/features/factory/factory-page'

export default function Page() {
  return (
    <Suspense>
      <FactoryPage />
    </Suspense>
  )
}
