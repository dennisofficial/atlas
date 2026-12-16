import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { toast } from 'sonner'

import { Dialog, DialogContent, DialogTitle } from '@dltech/atlas-ui/components/dialog'
import { Sheet, SheetContent, SheetTitle } from '@dltech/atlas-ui/components/sheet'
import { Toaster } from '@dltech/atlas-ui/components/sonner'

import { BrowserOverlay } from '../browser-overlay'

export const SLOT_ID = 'pane:e2e:1'

const CARD_STYLE = {
  position: 'fixed',
  left: '320px',
  top: '260px',
  width: '360px',
  height: '220px',
  transform: 'none',
  background: 'rgb(158,160,170)',
  borderRadius: '10px',
  padding: '16px',
  color: 'rgb(20,20,20)',
} as const

type Counters = {
  hostBackdropClicks?: number
  hostHeaderClicks?: number
  hostCardClicks?: number
}

const TOAST_ID = 'fixture-toast'
const TOAST_COLOR = 'rgb(210, 50, 60)'
const PORTAL_COLOR = 'rgb(35, 120, 220)'
const TOOLTIP_COLOR = 'rgb(250, 205, 40)'
const TOAST_STYLE: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  width: 300,
  padding: '10px 14px',
  borderRadius: 8,
  background: TOAST_COLOR,
  color: 'rgb(255,255,255)',
  font: '14px sans-serif',
}
const TOAST_BUTTON_STYLE: React.CSSProperties = {
  border: 0,
  borderRadius: 6,
  padding: '4px 10px',
  background: 'rgb(255,255,255)',
  color: 'rgb(20,20,20)',
  font: '13px sans-serif',
}
const PORTAL_STYLE: React.CSSProperties = {
  position: 'fixed',
  left: 600,
  top: 300,
  width: 320,
  height: 120,
  background: PORTAL_COLOR,
}
const TOOLTIP_STYLE: React.CSSProperties = {
  position: 'fixed',
  left: 620,
  top: 440,
  width: 300,
  height: 90,
  background: TOOLTIP_COLOR,
  pointerEvents: 'none',
}
function ToastBody() {
  const handleUndo = () => {
    const counters = window as unknown as { fixtureToastClicks?: number }
    counters.fixtureToastClicks = (counters.fixtureToastClicks ?? 0) + 1
  }
  return (
    <div id={TOAST_ID} style={TOAST_STYLE}>
      <span style={{ flex: 1 }}>Copied to clipboard</span>
      <button
        id={`${TOAST_ID}-action`}
        type="button"
        onClick={handleUndo}
        style={TOAST_BUTTON_STYLE}
      >
        Undo
      </button>
    </div>
  )
}
function useOverlayFixtures() {
  const [portal, setPortal] = useState(false)
  const [tooltip, setTooltip] = useState(false)
  useEffect(() => {
    const host = window as unknown as Record<string, unknown>
    host.fixtureToastClicks = 0
    host.fixtureToastOn = () =>
      toast.custom(() => <ToastBody />, { id: TOAST_ID, duration: Infinity })
    host.fixtureToastOff = () => toast.dismiss(TOAST_ID)
    host.fixturePortalOn = () => setPortal(true)
    host.fixturePortalOff = () => setPortal(false)
    host.fixtureTooltipOn = () => setTooltip(true)
    host.fixtureTooltipOff = () => setTooltip(false)
    const names = [
      'fixtureToastClicks',
      'fixtureToastOn',
      'fixtureToastOff',
      'fixturePortalOn',
      'fixturePortalOff',
      'fixtureTooltipOn',
      'fixtureTooltipOff',
    ]
    return () => {
      for (const name of names) Reflect.deleteProperty(host, name)
    }
  }, [])
  return { portal, tooltip }
}

const COUNTERS: Array<keyof Counters> = ['hostBackdropClicks', 'hostHeaderClicks', 'hostCardClicks']

function useClickCounters() {
  useEffect(() => {
    const counters = window as unknown as Counters
    for (const name of COUNTERS) counters[name] = 0
    const bump = (name: keyof Counters) => {
      counters[name] = (counters[name] ?? 0) + 1
    }
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (target.closest('[data-slot="dialog-overlay"]') !== null) bump('hostBackdropClicks')
      if (target.closest('#host-card') !== null) bump('hostCardClicks')
      if (target.closest('#host-header') !== null) bump('hostHeaderClicks')
    }
    const inputValues: string[] = []
    const fieldKeys: string[] = []
    Reflect.set(window, 'hostInputValues', inputValues)
    Reflect.set(window, 'hostFieldKeys', fieldKeys)
    const handleInput = (event: Event) => {
      if (event.target instanceof HTMLInputElement && event.target.id === 'host-field') {
        inputValues.push(event.target.value)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement && event.target.id === 'host-field') {
        fieldKeys.push(event.key)
      }
    }
    document.addEventListener('mousedown', handleMouseDown, true)
    document.addEventListener('input', handleInput, true)
    document.addEventListener('keydown', handleKeyDown, true)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown, true)
      document.removeEventListener('input', handleInput, true)
      document.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [])
}

function BrowserSlot(props: { left: number; top: number }) {
  return (
    <div
      id="host-pane"
      style={{
        position: 'absolute',
        left: props.left,
        top: props.top,
        width: 700,
        height: 480,
        borderRadius: 12,
        overflow: 'hidden',
      }}
    >
      <div data-native-browser-slot={SLOT_ID} style={{ width: '100%', height: '100%' }} />
    </div>
  )
}

function HostShell(props: { onOpen: () => void; sheet: boolean; children?: React.ReactNode }) {
  return (
    <div data-app-root style={{ display: 'contents' }}>
      <div
        id="host-shell"
        style={{ position: 'absolute', inset: '0', background: 'rgb(37,37,37)' }}
      >
        <div
          id="host-header"
          style={{
            position: 'absolute',
            left: '0',
            top: '0',
            right: '0',
            height: '64px',
            background: 'rgb(24,28,36)',
          }}
        >
          <button
            id="host-open-modal"
            type="button"
            onClick={props.onOpen}
            style={{
              position: 'absolute',
              left: '40px',
              top: '14px',
              width: '140px',
              height: '36px',
              border: '0',
              background: 'rgb(90,120,200)',
              color: 'rgb(255,255,255)',
              font: '14px sans-serif',
            }}
          >
            Open modal
          </button>
        </div>
        <div
          id="host-panel"
          style={{
            position: 'absolute',
            left: '40px',
            top: '200px',
            width: '400px',
            height: '200px',
            background: 'rgb(48,48,52)',
          }}
        />
        {props.sheet ? null : <BrowserSlot left={560} top={120} />}
      </div>
      {props.children}
    </div>
  )
}

function Host() {
  const [open, setOpen] = useState(false)
  const [sheet, setSheet] = useState(false)
  const { portal, tooltip } = useOverlayFixtures()
  useClickCounters()
  useEffect(() => {
    Reflect.set(window, 'fixtureOpenModal', () => setOpen(true))
    Reflect.set(window, 'fixtureSetModal', (next: boolean) => setOpen(next))
    Reflect.set(window, 'fixtureSetSheet', (next: boolean) => setSheet(next))
    return () => {
      Reflect.deleteProperty(window, 'fixtureOpenModal')
      Reflect.deleteProperty(window, 'fixtureSetModal')
      Reflect.deleteProperty(window, 'fixtureSetSheet')
    }
  }, [])
  return (
    <>
      <BrowserOverlay />
      <HostShell onOpen={() => setOpen(true)} sheet={sheet}>
        <Toaster position="top-center" offset={240} toastOptions={{ unstyled: true }} />
      </HostShell>
      {portal
        ? createPortal(<div id="fixture-portal" style={PORTAL_STYLE} />, document.body)
        : null}
      {tooltip
        ? createPortal(<div id="fixture-tooltip" style={TOOLTIP_STYLE} />, document.body)
        : null}
      <Sheet open={sheet} onOpenChange={setSheet}>
        <SheetContent
          showCloseButton={false}
          style={{
            position: 'fixed',
            left: 520,
            top: 80,
            width: 760,
            height: 560,
            padding: 0,
            background: 'rgb(48,48,52)',
            transform: 'none',
          }}
        >
          <SheetTitle style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden' }}>
            Session browser
          </SheetTitle>
          <BrowserSlot left={40} top={40} />
        </SheetContent>
      </Sheet>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent id="host-card" style={CARD_STYLE} showCloseButton={false}>
          <DialogTitle style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden' }}>
            Browser composition
          </DialogTitle>
          <input
            id="host-field"
            aria-label="Host field"
            style={{ width: '100%', height: '36px', font: '14px sans-serif' }}
          />
        </DialogContent>
      </Dialog>
    </>
  )
}

const container = document.getElementById('root')
if (container !== null) createRoot(container).render(<Host />)
