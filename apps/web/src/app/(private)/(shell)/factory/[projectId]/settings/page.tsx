import { Suspense } from 'react'
import { FactorySettingsRoute } from '@/features/factory/factory-settings-route'

export default function Page() {
  return (
    <Suspense>
      <FactorySettingsRoute />
    </Suspense>
  )
}
