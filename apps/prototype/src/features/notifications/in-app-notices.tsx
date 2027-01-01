'use client'

import { usePathname } from 'next/navigation'

import { useInAppNotices } from './use-in-app-notices'

export function InAppNotices() {
  useInAppNotices(usePathname() === '/factory' ? [] : undefined)
  return null
}
