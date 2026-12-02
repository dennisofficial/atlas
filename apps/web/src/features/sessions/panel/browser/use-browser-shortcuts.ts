'use client'

import { useEffect, useRef, type RefObject } from 'react'

import { numberedBrowserTabId, relativeBrowserTabId } from '@dltech/atlas-client/browser'

import { EDesktopShortcut, type DesktopShortcut } from '@/features/desktop/desktop-shortcut'
import { EBrowserZoomDirection } from '@/features/threads/panel/preview/desktop/pane-command'
import {
  EShortcutTargetKind,
  registerShortcutTarget,
} from '@/features/desktop/desktop-shortcut-targets'

import type { BrowserCommands } from './use-browser-commands'

export type BrowserFindIntent = { forward: boolean; next: boolean }

export type BrowserShortcutContext = {
  tabs: readonly { id: string }[]
  activeId: string | undefined
  commands: BrowserCommands
  find: (intent: BrowserFindIntent) => void
}

const relativeOffsetOf = (action: EDesktopShortcut): number | undefined => {
  if (action === EDesktopShortcut.NextTab) return 1
  if (action === EDesktopShortcut.PreviousTab) return -1
  return undefined
}

const zoomOf = (action: EDesktopShortcut): EBrowserZoomDirection | undefined => {
  if (action === EDesktopShortcut.ZoomIn) return EBrowserZoomDirection.In
  if (action === EDesktopShortcut.ZoomOut) return EBrowserZoomDirection.Out
  if (action === EDesktopShortcut.ZoomReset) return EBrowserZoomDirection.Reset
  return undefined
}

export function runBrowserShortcut(
  args: { shortcut: DesktopShortcut } & BrowserShortcutContext,
): boolean {
  const { shortcut, tabs, activeId, commands, find } = args
  const hasTab = activeId !== undefined
  switch (shortcut.action) {
    case EDesktopShortcut.CloseTab:
      if (activeId === undefined) return false
      commands.close(activeId)
      return true
    case EDesktopShortcut.NewTab:
      commands.open()
      return true
    case EDesktopShortcut.Back:
      if (!hasTab) return false
      commands.back()
      return true
    case EDesktopShortcut.Forward:
      if (!hasTab) return false
      commands.forward()
      return true
    case EDesktopShortcut.Reload:
      if (!hasTab) return false
      commands.reload()
      return true
    case EDesktopShortcut.ReloadIgnoringCache:
      if (!hasTab) return false
      commands.reloadIgnoringCache()
      return true
    case EDesktopShortcut.FocusAddress:
      commands.focusAddress()
      return true
    case EDesktopShortcut.Find:
      find({ forward: true, next: false })
      return true
    case EDesktopShortcut.FindNext:
      find({ forward: true, next: true })
      return true
    case EDesktopShortcut.FindPrevious:
      find({ forward: false, next: true })
      return true
    case EDesktopShortcut.Stop:
      if (!hasTab) return false
      commands.stop()
      return true
  }
  const offset = relativeOffsetOf(shortcut.action)
  if (offset !== undefined) {
    const id = relativeBrowserTabId({ tabs, activeId, offset })
    if (id === undefined) return false
    commands.activate(id)
    return true
  }
  if (shortcut.action === EDesktopShortcut.SelectTab) {
    const id = numberedBrowserTabId({ tabs, index: shortcut.index ?? -1 })
    if (id === undefined) return false
    commands.activate(id)
    return true
  }
  const direction = zoomOf(shortcut.action)
  return direction === undefined ? false : commands.zoom(direction)
}

export function useBrowserShortcuts(args: {
  rootRef: RefObject<HTMLElement | null>
  activePaneId: () => string | undefined
  context: BrowserShortcutContext
}): void {
  const latest = useRef(args)
  useEffect(() => {
    latest.current = args
  })
  useEffect(
    () =>
      registerShortcutTarget({
        kind: EShortcutTargetKind.Browser,
        element: () => latest.current.rootRef.current,
        paneId: () => latest.current.activePaneId(),
        run: (shortcut) => runBrowserShortcut({ shortcut, ...latest.current.context }),
      }),
    [],
  )
}
