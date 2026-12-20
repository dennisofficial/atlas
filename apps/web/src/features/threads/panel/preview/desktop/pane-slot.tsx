'use client'

import { useEffect, useRef, useState } from 'react'
import { Loader2Icon, RotateCwIcon, TriangleAlertIcon } from 'lucide-react'

import { Button } from '@dltech/atlas-ui/components/button'

import { usePreviewBrowser } from '../../../data/preview-browser/use-preview-browser'
import { changeRegistry, hidden, shown } from '../frame-registry'
import { sendPaneCommand, paneNativeEvents } from './pane-client'
import type { PaneCommand } from './pane-command'
import { claimPaneOverlay } from './pane-overlay'
import { usePaneState } from './pane-state'
import { createPaneSync, type PaneSync } from './pane-sync'
import { paneTargetOf } from './pane-target'
import { usePaneFaultFocus } from './use-pane-fault-focus'

type PaneDestination = { kind: 'show' | 'navigate'; url: string }

const destinationOf = (command: PaneCommand): PaneDestination | null =>
  command.kind === 'show' || command.kind === 'navigate'
    ? { kind: command.kind, url: command.url }
    : null

const sameDestination = ({
  left,
  right,
}: {
  left: PaneDestination
  right: PaneDestination
}): boolean => left.kind === right.kind && left.url === right.url

function PaneLoading() {
  return (
    <div
      role="status"
      aria-label="Loading page"
      className="pointer-events-none absolute inset-0 flex items-center justify-center bg-background"
    >
      <Loader2Icon aria-hidden className="size-5 animate-spin text-muted-foreground" />
    </div>
  )
}

function PaneFault(props: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-background px-6 text-center"
    >
      <TriangleAlertIcon aria-hidden className="size-5 text-destructive" />
      <p className="max-w-sm text-sm text-muted-foreground">{props.message}</p>
      <Button variant="outline" size="sm" onClick={props.onRetry}>
        <RotateCwIcon data-icon="inline-start" />
        Retry
      </Button>
    </div>
  )
}

export function PaneSlot(props: { id: string; url: string; profileId?: string | undefined }) {
  const { id, url, profileId } = props
  const [element, setElement] = useState<HTMLDivElement | null>(null)
  const [frame, setFrame] = useState<HTMLDivElement | null>(null)
  const [failed, setFailed] = useState(false)
  const sync = useRef<PaneSync | undefined>(undefined)
  const retryCommand = useRef<PaneCommand | undefined>(undefined)
  const latest = useRef(url)
  const target = paneTargetOf(id)
  const saved = usePreviewBrowser(target?.threadId ?? '')
  const savedTab = saved.state.tabs.find((tab) => tab.id === target?.tabId)
  const history = useRef(
    savedTab === undefined ? undefined : { entries: savedTab.history, index: savedTab.index },
  )
  const native = usePaneState(id)
  const nativeEvents = paneNativeEvents()

  useEffect(() => {
    latest.current = url
    history.current =
      savedTab === undefined ? undefined : { entries: savedTab.history, index: savedTab.index }
  }, [url, savedTab])

  useEffect(() => {
    retryCommand.current = undefined
    setFailed(false)
  }, [id])

  useEffect(() => {
    const visibleTarget = paneTargetOf(id)
    if (element === null || visibleTarget === null) return
    changeRegistry((registry) => shown({ registry, slot: { ...visibleTarget, element } }))
    return () => changeRegistry((registry) => hidden({ registry, element }))
  }, [element, id])

  useEffect(() => {
    if (element === null) return
    const held = createPaneSync({
      element,
      id,
      url: latest.current,
      history: history.current,
      profileId,
      send: async (command) => {
        const delivered = await sendPaneCommand({ id, command })
        const destination = destinationOf(command)
        if (destination === null) return delivered
        if (!delivered) {
          retryCommand.current = command
          setFailed(true)
          return delivered
        }
        const retried =
          retryCommand.current === undefined ? null : destinationOf(retryCommand.current)
        if (retried === null || !sameDestination({ left: destination, right: retried }))
          return delivered
        retryCommand.current = undefined
        setFailed(false)
        return delivered
      },
    })
    sync.current = held
    return () => {
      held.stop()
      sync.current = undefined
    }
  }, [element, id, profileId])

  useEffect(() => {
    sync.current?.apply(url)
  }, [url])

  useEffect(() => {
    if (!failed || native === undefined) return
    if (native.crashed || native.error !== null || native.loading || native.url !== url) return
    retryCommand.current = undefined
    setFailed(false)
  }, [failed, native, url])

  const faulted = native?.crashed === true || (native?.error ?? null) !== null || failed
  usePaneFaultFocus({ slot: frame, faulted })
  useEffect(() => {
    void claimPaneOverlay({ id, source: 'fault', open: faulted })
    return () => {
      void claimPaneOverlay({ id, source: 'fault', open: false })
    }
  }, [faulted, id])

  const uninitialized =
    nativeEvents && (native === undefined || (native.url === '' && native.loading))
  useEffect(() => {
    void claimPaneOverlay({ id, source: 'initial-loading', open: uninitialized && !faulted })
    return () => {
      void claimPaneOverlay({ id, source: 'initial-loading', open: false })
    }
  }, [faulted, id, uninitialized])

  const handleRetry = () => {
    sync.current?.retry(retryCommand.current ?? { kind: 'reload' })
  }

  const loading = !faulted && nativeEvents && (native === undefined || native.loading)

  return (
    <div ref={setFrame} tabIndex={-1} className="relative size-full outline-none">
      <div ref={setElement} className="size-full" data-native-browser-slot={id} />
      {loading ? <PaneLoading /> : null}
      {faulted ? (
        <PaneFault
          message={native?.error ?? 'This page stopped responding.'}
          onRetry={handleRetry}
        />
      ) : null}
    </div>
  )
}
