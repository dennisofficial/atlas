'use client'

import { useEffect, useRef } from 'react'

import {
  EShortcutTargetKind,
  registerShortcutTarget,
  type ShortcutTarget,
} from '@/features/desktop/desktop-shortcut-targets'

import type { SessionPaneState } from './pane-state'
import { ESessionPaneTab } from './pane-tab'
import { runSessionCloseShortcut } from './session-close-shortcut'

export type SessionClosePane = Pick<
  SessionPaneState,
  'tab' | 'sheetOpen' | 'collapsed' | 'openDetails'
>

export type SessionCloseShortcutArgs = {
  enabled: boolean
  sessionId: string
  pane: SessionClosePane
  isMobile: boolean
  deselect: () => void
  register?: (target: ShortcutTarget) => () => void
}

const PANEL_OWNER_ATTRIBUTE = 'data-session-panel-owner'

const sessionPanelOwner = (sessionId: string): Element | null => {
  for (const owner of document.querySelectorAll(`[${PANEL_OWNER_ATTRIBUTE}]`)) {
    if (owner.getAttribute(PANEL_OWNER_ATTRIBUTE) === sessionId) return owner
  }
  return null
}

const scopeOf = (args: SessionCloseShortcutArgs): Element | null => {
  if (!args.isMobile) return document.documentElement
  return args.pane.sheetOpen ? sessionPanelOwner(args.sessionId) : document.documentElement
}

const panelOpenOf = (args: SessionCloseShortcutArgs): boolean =>
  args.isMobile
    ? args.pane.sheetOpen && args.pane.tab !== ESessionPaneTab.Details
    : !args.pane.collapsed

export function useSessionCloseShortcut(args: SessionCloseShortcutArgs): void {
  const latest = useRef(args)
  useEffect(() => {
    latest.current = args
  })
  const { enabled } = args
  const register = args.register ?? registerShortcutTarget
  useEffect(() => {
    if (!enabled) return
    return register({
      kind: EShortcutTargetKind.Session,
      element: () => scopeOf(latest.current),
      paneId: () => undefined,
      run: (shortcut) =>
        runSessionCloseShortcut({
          shortcut,
          panelOpen: panelOpenOf(latest.current),
          showDetails: () => latest.current.pane.openDetails(),
          deselect: () => latest.current.deselect(),
        }),
    })
  }, [enabled, register])
}
