'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

import { type ESettingsPage, hrefOfPage } from './settings-nav'

export function SettingsRedirect({ to }: { to: ESettingsPage }) {
  const router = useRouter()

  useEffect(() => {
    router.replace(hrefOfPage(to))
  }, [router, to])

  return null
}
