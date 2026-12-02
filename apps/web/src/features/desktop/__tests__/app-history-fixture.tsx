'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { BrowserTab } from '@/features/sessions/panel/browser/browser-tab'
import { useSessionPane } from '@/features/sessions/panel/pane-state'
import { ESessionPaneTab } from '@/features/sessions/panel/pane-tab'
import { useSessionCloseShortcut } from '@/features/sessions/panel/use-session-close-shortcut'

import { EDesktopShortcut } from '../desktop-shortcut'
import { EShortcutTargetKind, registerShortcutTarget } from '../desktop-shortcut-targets'
import { useDesktopHistory } from '../use-desktop-history'
import { useIsDesktop } from '../use-is-desktop'

export const THREADS_PATH = '/threads'
export const SESSION_PATH = '/sessions/s1'
export const NESTED_PATH = '/sessions/s1/threads/t1'
export const FIXTURE_SESSION = 'e2e'

const SHELL_STYLE = {
  position: 'absolute',
  inset: 0,
  background: 'rgb(37,37,37)',
} as const

const TRANSCRIPT_STYLE = {
  position: 'absolute',
  left: 24,
  top: 120,
  width: 160,
  height: 420,
  color: 'rgb(220,220,220)',
  font: '13px sans-serif',
} as const

const BUTTON_STYLE = {
  position: 'absolute',
  left: 24,
  width: 200,
  height: 32,
  font: '13px sans-serif',
} as const

const BROWSER_STYLE = {
  position: 'absolute',
  left: 300,
  top: 80,
  width: 760,
  height: 'calc(100vh - 160px)',
  borderRadius: 12,
  overflow: 'hidden',
} as const

const FILE_STYLE = {
  position: 'absolute',
  left: 24,
  top: 560,
  width: 220,
  height: 80,
  background: 'rgb(60,60,64)',
  color: 'rgb(220,220,220)',
  font: '13px sans-serif',
} as const

type Route = { path: string; push: (path: string) => void }

const routeOf = (): string => {
  const hash = window.location.hash
  return hash.startsWith('#/') ? hash.slice(1) : THREADS_PATH
}

export function useFixtureRoute(): Route {
  const [path, setPath] = useState(routeOf)
  useEffect(() => {
    const handlePop = () => setPath(routeOf())
    window.addEventListener('popstate', handlePop)
    window.addEventListener('hashchange', handlePop)
    return () => {
      window.removeEventListener('popstate', handlePop)
      window.removeEventListener('hashchange', handlePop)
    }
  }, [])
  const push = useCallback((next: string) => {
    window.history.pushState({}, '', `#${next}`)
    setPath(next)
  }, [])
  return { path, push }
}

export function useAppHistoryBridge(): void {
  const desktop = useIsDesktop()
  useDesktopHistory({ enabled: desktop, navigation: window.history })
}

const counters = { deselects: 0, fileCloses: 0 }
Reflect.set(window, '__appHistoryCounters', counters)

export function AppHistoryRouteSnapshot({ path }: { path: string }) {
  useEffect(() => {
    Reflect.set(window, '__appHistoryRoute', {
      path,
      hash: window.location.hash,
      historyLength: window.history.length,
    })
  })
  return null
}

function useFixtureFileTarget(args: { open: boolean; close: () => void }): void {
  const { open, close } = args
  useEffect(() => {
    if (!open) return
    return registerShortcutTarget({
      kind: EShortcutTargetKind.File,
      element: () => document.getElementById('fixture-file'),
      paneId: () => undefined,
      run: (shortcut) => {
        if (shortcut.action !== EDesktopShortcut.CloseTab) return false
        counters.fileCloses += 1
        close()
        return true
      },
    })
  }, [open, close])
}

type SessionFixtureProps = Route & { onNested: () => void }

export function SessionFixture(props: SessionFixtureProps) {
  const { push, onNested } = props
  const pane = useSessionPane(FIXTURE_SESSION)
  const [fileOpen, setFileOpen] = useState(true)
  const openedPanel = useRef(false)
  useEffect(() => {
    if (openedPanel.current) return
    openedPanel.current = true
    pane.openTab(ESessionPaneTab.Files)
  }, [pane])
  const handleDeselect = useCallback(() => {
    counters.deselects += 1
    push(THREADS_PATH)
  }, [push])
  useSessionCloseShortcut({
    enabled: true,
    sessionId: FIXTURE_SESSION,
    pane,
    isMobile: false,
    deselect: handleDeselect,
  })
  const closeFile = useCallback(() => setFileOpen(false), [])
  useFixtureFileTarget({ open: fileOpen, close: closeFile })
  useEffect(() => {
    Reflect.set(window, '__appHistorySession', {
      path: props.path,
      fileOpen,
      deselects: counters.deselects,
      fileCloses: counters.fileCloses,
      tab: pane.tab,
      collapsed: pane.collapsed,
      detailsOpen: pane.detailsOpen,
      sheetOpen: pane.sheetOpen,
    })
  })
  return (
    <div id="host-shell" style={SHELL_STYLE}>
      <div id="fixture-transcript" style={TRANSCRIPT_STYLE}>
        <p>Selected session</p>
        <p>{props.path}</p>
      </div>
      <button
        id="fixture-open-nested"
        type="button"
        onClick={onNested}
        style={{ ...BUTTON_STYLE, top: 40 }}
      >
        Open thread
      </button>
      <div id="session-browser-host" style={BROWSER_STYLE}>
        <div
          data-shortcut-browser
          style={{ display: 'flex', height: '100%', flexDirection: 'column' }}
        >
          <BrowserTab sessionId={FIXTURE_SESSION} ports={[]} loaded />
        </div>
      </div>
      {fileOpen ? (
        <div id="fixture-file" style={FILE_STYLE}>
          file.ts
        </div>
      ) : null}
    </div>
  )
}
