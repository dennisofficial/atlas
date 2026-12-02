'use client'

import { useCallback, useEffect, useState } from 'react'

import type { PreviewPort } from '@dltech/atlas-ui/ai/preview-browser'

import { focusDesktopHost } from '@/features/desktop/desktop-controls-bridge'
import {
  openTab,
  closeTab,
  activateTab,
  currentUrlOf,
  NEW_TAB_URL,
  navigated,
  reloaded,
  steppedBack,
  steppedForward,
  updateTab,
  type BrowserState,
  type BrowserTab,
} from '@/features/threads/data/preview-browser/browser-model'
import type { BrowserChange } from '@/features/threads/data/preview-browser/browser-store'
import { resolveAddress } from '@/features/threads/data/preview-browser/resolve-address'
import type {
  EBrowserZoomDirection,
  PaneCommand,
} from '@/features/threads/panel/preview/desktop/pane-command'

import { closeShellTab } from './browser-shell'

export type BrowserCommands = {
  addressFocus: number
  refusal: string | null
  open: () => void
  close: (id: string) => void
  activate: (id: string) => void
  navigate: (input: string) => void
  back: () => void
  forward: () => void
  reload: () => void
  reloadIgnoringCache: () => void
  stop: () => void
  zoom: (direction: EBrowserZoomDirection) => boolean
  focusAddress: () => void
  retryRefused: () => void
}

const REFUSAL = 'The browser did not accept that command.'

export function useBrowserCommands(args: {
  sessionId: string
  tab: BrowserTab | undefined
  ports: PreviewPort[]
  shell: boolean
  update: (change: BrowserChange) => BrowserState
  run: (command: PaneCommand) => Promise<boolean>
  onNavigate?: (url: string) => void
  onClosed?: (args: { activeId: string | undefined }) => void
}): BrowserCommands {
  const { sessionId, tab, ports, shell, update, run, onNavigate, onClosed } = args
  const [refused, setRefused] = useState<PaneCommand | undefined>(undefined)
  const [addressFocus, setAddressFocus] = useState(0)
  const pageUsable = tab !== undefined && currentUrlOf(tab) !== NEW_TAB_URL

  useEffect(() => {
    setRefused(undefined)
  }, [tab?.id])

  const reflect = useCallback(
    (command: PaneCommand) => {
      setRefused(undefined)
      void run(command).then((accepted) => {
        if (!accepted) setRefused(command)
      })
    },
    [run],
  )

  const change = useCallback(
    (next: (heldTab: BrowserTab) => BrowserTab) => {
      if (tab === undefined) return
      update(({ state }) => updateTab({ state, id: tab.id, change: next }))
    },
    [tab, update],
  )

  const focusAddress = useCallback(() => {
    void focusDesktopHost(window).then(() => setAddressFocus((held) => held + 1))
  }, [])

  const open = useCallback(() => {
    update(({ state }) => openTab({ state }))
    focusAddress()
  }, [focusAddress, update])

  const close = useCallback(
    (id: string) => {
      if (shell) closeShellTab({ sessionId, tabId: id })
      const wasActive = tab?.id === id
      const next = update(({ state }) => closeTab({ state, id }))
      if (wasActive && next.activeId !== id) onClosed?.({ activeId: next.activeId })
    },
    [onClosed, sessionId, shell, tab, update],
  )

  const activate = useCallback(
    (id: string) => {
      update(({ state }) => activateTab({ state, id }))
    },
    [update],
  )

  const navigate = useCallback(
    (input: string) => {
      if (tab === undefined) return
      const target = resolveAddress({
        input,
        currentUrl: tab.history[tab.index] ?? '',
        ports,
        allowExternal: true,
      })
      if (target === null) return
      change((heldTab) => navigated({ tab: heldTab, url: target }))
      onNavigate?.(target)
    },
    [change, onNavigate, ports, tab],
  )

  const back = useCallback(() => {
    if (!pageUsable) return
    if (shell) {
      reflect({ kind: 'back' })
      return
    }
    change(steppedBack)
  }, [change, pageUsable, reflect, shell])

  const forward = useCallback(() => {
    if (!pageUsable) return
    if (shell) {
      reflect({ kind: 'forward' })
      return
    }
    change(steppedForward)
  }, [change, pageUsable, reflect, shell])

  const reload = useCallback(() => {
    if (!pageUsable) return
    if (shell) {
      reflect({ kind: 'reload' })
      return
    }
    change(reloaded)
  }, [change, pageUsable, reflect, shell])

  const reloadIgnoringCache = useCallback(() => {
    if (!pageUsable) return
    if (shell) {
      reflect({ kind: 'reloadIgnoringCache' })
      return
    }
    change(reloaded)
  }, [change, pageUsable, reflect, shell])

  const stop = useCallback(() => {
    if (!pageUsable) return
    reflect({ kind: 'stop' })
  }, [pageUsable, reflect])

  const zoom = useCallback(
    (direction: EBrowserZoomDirection) => {
      if (!pageUsable || !shell) return false
      reflect({ kind: 'zoom', direction })
      return true
    },
    [pageUsable, reflect, shell],
  )

  const retryRefused = useCallback(() => reflect(refused ?? { kind: 'reload' }), [reflect, refused])

  return {
    addressFocus,
    refusal: refused === undefined ? null : REFUSAL,
    open,
    close,
    activate,
    navigate,
    back,
    forward,
    reload,
    reloadIgnoringCache,
    stop,
    zoom,
    focusAddress,
    retryRefused,
  }
}
