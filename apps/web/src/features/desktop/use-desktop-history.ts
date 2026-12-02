'use client'

import { useEffect, useRef } from 'react'

import { EDesktopShortcut, type DesktopShortcut } from './desktop-shortcut'
import { EShortcutTargetKind, registerShortcutTarget } from './desktop-shortcut-targets'

export type DesktopHistoryPort = {
  back: () => void
  forward: () => void
}

function runDesktopHistory(args: {
  shortcut: DesktopShortcut
  navigation: DesktopHistoryPort
}): boolean {
  if (args.shortcut.action === EDesktopShortcut.Back) {
    args.navigation.back()
    return true
  }
  if (args.shortcut.action === EDesktopShortcut.Forward) {
    args.navigation.forward()
    return true
  }
  return false
}

export function useDesktopHistory(args: {
  enabled: boolean
  navigation: DesktopHistoryPort
}): void {
  const latest = useRef(args)
  useEffect(() => {
    latest.current = args
  })
  useEffect(() => {
    if (!args.enabled) return
    return registerShortcutTarget({
      kind: EShortcutTargetKind.Application,
      element: () => document.documentElement,
      paneId: () => undefined,
      run: (shortcut) => runDesktopHistory({ shortcut, navigation: latest.current.navigation }),
    })
  }, [args.enabled])
}
