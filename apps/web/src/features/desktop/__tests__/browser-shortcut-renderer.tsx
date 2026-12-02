import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'

import { Dialog, DialogContent, DialogTitle } from '@dltech/atlas-ui/components/dialog'
import { Sheet, SheetContent, SheetTitle } from '@dltech/atlas-ui/components/sheet'

import { BrowserTab } from '@/features/sessions/panel/browser/browser-tab'
import { usePreviewBrowser } from '@/features/threads/data/preview-browser/use-preview-browser'
import { PaneReports } from '@/features/threads/panel/preview/desktop/pane-reports'
import { usePaneStates } from '@/features/threads/panel/preview/desktop/pane-state'

import { BrowserOverlay } from '../browser-overlay'
import { DesktopControls } from '../desktop-controls'
import {
  AppHistoryRouteSnapshot,
  NESTED_PATH,
  SESSION_PATH,
  SessionFixture,
  THREADS_PATH,
  useAppHistoryBridge,
  useFixtureRoute,
} from './app-history-fixture'

const SESSION = 'e2e'

const HIDDEN_TITLE = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
} as const

const SHELL_STYLE = {
  position: 'absolute',
  inset: 0,
  background: 'rgb(37,37,37)',
} as const

const BROWSER_HOST_STYLE = {
  position: 'absolute',
  left: 200,
  top: 60,
  width: 760,
  height: 'calc(100vh - 120px)',
  borderRadius: 12,
  overflow: 'hidden',
} as const

const COMPOSER_STYLE = {
  position: 'absolute',
  left: 40,
  top: 120,
  width: 140,
  height: 200,
  font: '14px sans-serif',
} as const

const BUTTON_STYLE = {
  position: 'absolute',
  left: 40,
  width: 120,
  height: 32,
  font: '13px sans-serif',
} as const

const SHEET_HEADER_STYLE = {
  display: 'flex',
  flexShrink: 0,
  alignItems: 'center',
  gap: 8,
  height: 36,
  padding: '0 8px',
} as const

const SHEET_BUTTON_STYLE = {
  height: 28,
  padding: '0 10px',
  font: '13px sans-serif',
} as const

type FixtureState = {
  tabs: { id: string; url: string }[]
  activeId: string | null
  nextId: number
  panes: {
    id: string
    url: string
    loading: boolean
    error: string | null
    canGoBack: boolean
    canGoForward: boolean
  }[]
}

function ShortcutRecorder() {
  useEffect(() => {
    const received: { at: number; payload: unknown }[] = []
    Reflect.set(window, '__shortcutReceived', received)
    const bridge: unknown = Reflect.get(window, 'atlasDesktop')
    const on = Reflect.get(bridge as object, 'onShortcut')
    const off = Reflect.get(bridge as object, 'offShortcut')
    const listener = (payload: unknown) => received.push({ at: Date.now(), payload })
    if (typeof on === 'function') on.call(bridge, listener)
    return () => {
      if (typeof off === 'function') off.call(bridge, listener)
    }
  }, [])
  return null
}

function Snapshot() {
  const { state } = usePreviewBrowser(SESSION)
  const panes = usePaneStates()
  const snapshot: FixtureState = {
    tabs: state.tabs.map((tab) => ({ id: tab.id, url: tab.history[tab.index] ?? '' })),
    activeId: state.activeId ?? null,
    nextId: state.nextId,
    panes: [...panes].map(([id, record]) => ({
      id,
      url: record.url,
      loading: record.loading,
      error: record.error,
      canGoBack: record.canGoBack,
      canGoForward: record.canGoForward,
    })),
  }
  const serialized = JSON.stringify(snapshot)
  useEffect(() => {
    Reflect.set(window, '__shortcutState', JSON.parse(serialized))
  }, [serialized])
  return null
}

function BrowserPane() {
  return (
    <div data-shortcut-browser style={{ display: 'flex', height: '100%', flexDirection: 'column' }}>
      <BrowserTab sessionId={SESSION} ports={[]} loaded />
    </div>
  )
}

function Host(props: {
  sheet: boolean
  dialog: boolean
  onSession: () => void
  onSheet: () => void
  onDialog: () => void
  onSheetChange: (open: boolean) => void
  onDialogChange: (open: boolean) => void
}) {
  return (
    <div data-app-root style={{ display: 'contents' }}>
      <div id="host-shell" style={SHELL_STYLE}>
        <button
          id="fixture-sheet"
          type="button"
          onClick={props.onSheet}
          style={{ ...BUTTON_STYLE, top: 40 }}
        >
          Sheet
        </button>
        <button
          id="fixture-dialog"
          type="button"
          onClick={props.onDialog}
          style={{ ...BUTTON_STYLE, top: 78 }}
        >
          Dialog
        </button>
        <button
          id="session-link"
          type="button"
          onClick={props.onSession}
          style={{ ...BUTTON_STYLE, top: 20 }}
        >
          Open session
        </button>
        <textarea id="composer" aria-label="Composer" style={COMPOSER_STYLE} />
        <div id="browser-host" style={BROWSER_HOST_STYLE}>
          {props.sheet ? null : <BrowserPane />}
        </div>
      </div>
      <Sheet open={props.sheet} onOpenChange={props.onSheetChange}>
        <SheetContent showCloseButton={false}>
          <SheetTitle style={HIDDEN_TITLE}>Session browser</SheetTitle>
          <div
            style={{
              display: 'flex',
              height: '100%',
              minHeight: 0,
              flexDirection: 'column',
            }}
          >
            <div style={SHEET_HEADER_STYLE}>
              <button
                id="fixture-dialog-open"
                type="button"
                onClick={props.onDialog}
                style={SHEET_BUTTON_STYLE}
              >
                Open dialog
              </button>
              <button
                id="fixture-close-sheet"
                type="button"
                onClick={() => props.onSheetChange(false)}
                style={SHEET_BUTTON_STYLE}
              >
                Close sheet
              </button>
            </div>
            <div style={{ position: 'relative', flex: '1 1 0%', minHeight: 0 }}>
              <BrowserPane />
            </div>
          </div>
        </SheetContent>
      </Sheet>
      <Dialog open={props.dialog} onOpenChange={props.onDialogChange}>
        <DialogContent showCloseButton={false}>
          <DialogTitle>Shortcut fixture dialog</DialogTitle>
          <input
            id="dialog-field"
            aria-label="Dialog field"
            style={{ width: '100%', height: 32 }}
          />
          <button
            id="fixture-dismiss-dialog"
            type="button"
            onClick={() => props.onDialogChange(false)}
            style={{ ...SHEET_BUTTON_STYLE, marginTop: 12 }}
          >
            Dismiss
          </button>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function Root() {
  const route = useFixtureRoute()
  const [sheet, setSheet] = useState(false)
  const [dialog, setDialog] = useState(false)
  useAppHistoryBridge()
  return (
    <>
      <BrowserOverlay />
      <Snapshot />
      <ShortcutRecorder />
      <DesktopControls />
      <PaneReports />
      <AppHistoryRouteSnapshot path={route.path} />
      {route.path === THREADS_PATH ? (
        <Host
          sheet={sheet}
          dialog={dialog}
          onSession={() => route.push(SESSION_PATH)}
          onSheet={() => setSheet((held) => !held)}
          onDialog={() => setDialog(true)}
          onSheetChange={setSheet}
          onDialogChange={setDialog}
        />
      ) : (
        <SessionFixture
          path={route.path}
          push={route.push}
          onNested={() => route.push(NESTED_PATH)}
        />
      )}
    </>
  )
}

const container = document.getElementById('root')
if (container !== null) {
  try {
    window.localStorage.clear()
  } catch {}
  createRoot(container).render(<Root />)
}
