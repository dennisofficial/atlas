'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

import { DESKTOP_NAVIGATE_EVENT, isInAppPath } from '@dltech/atlas-wire/web'

import { desktopBridgeOf, watchDesktopBridge } from './desktop-bridge'
import { useDesktopHistory } from './use-desktop-history'

export function desktopPathOf(event: Event): string | null {
  const detail = event instanceof CustomEvent ? event.detail : null
  return typeof detail === 'string' && isInAppPath(detail) ? detail : null
}

export function watchDesktopNavigation({
  host,
  navigate,
}: {
  host: object
  navigate: (path: string) => void
}): () => void {
  return watchDesktopBridge({
    bridge: desktopBridgeOf(host),
    event: 'onNavigate',
    onReport: (path) => {
      if (typeof path !== 'string' || !isInAppPath(path)) return false
      navigate(path)
      return true
    },
  })
}

export function useDesktopNavigation(desktop: boolean): void {
  const router = useRouter()
  useDesktopHistory({ enabled: desktop, navigation: router })
  useEffect(() => {
    if (!desktop) return
    const handleNavigate = (event: Event) => {
      const path = desktopPathOf(event)
      if (path !== null) router.push(path)
    }
    const unwatch = watchDesktopNavigation({ host: window, navigate: (path) => router.push(path) })
    window.addEventListener(DESKTOP_NAVIGATE_EVENT, handleNavigate)
    return () => {
      unwatch()
      window.removeEventListener(DESKTOP_NAVIGATE_EVENT, handleNavigate)
    }
  }, [desktop, router])
}
