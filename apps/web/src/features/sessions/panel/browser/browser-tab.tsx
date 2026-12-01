'use client'

import { useEffect, useMemo, useState } from 'react'
import { GlobeIcon } from 'lucide-react'

import {
  PreviewBrowser,
  type PreviewBrowserTab,
  type PreviewPort,
  type Viewport,
} from '@dltech/atlas-ui/ai/preview-browser'
import { Notice } from '@dltech/atlas-ui/ai/notice'
import { Button } from '@dltech/atlas-ui/components/button'

import {
  activateTab,
  activeTabOf,
  canGoBack,
  canGoForward,
  closeTab,
  currentUrlOf,
  navigated,
  NEW_TAB_URL,
  openTab,
  reloaded,
  steppedBack,
  steppedForward,
  updateTab,
  withViewport,
  type BrowserTab,
} from '@/features/threads/data/preview-browser/browser-model'
import { liveKeyOf } from '@/features/threads/data/preview-browser/live-tabs'
import { resolveAddress } from '@/features/threads/data/preview-browser/resolve-address'
import { titleOf } from '@/features/threads/data/preview-browser/tab-title'
import { usePreviewBrowser } from '@/features/threads/data/preview-browser/use-preview-browser'
import { previewPortForUrl } from '@/features/threads/data/preview-ports'
import { useFrameRegistry } from '@/features/threads/panel/preview/frame-registry'
import { paneTargetIdOf } from '@/features/threads/panel/preview/desktop/pane-target'
import type { PaneCommand } from '@/features/threads/panel/preview/desktop/pane-command'
import { usePaneStates } from '@/features/threads/panel/preview/desktop/pane-state'
import { PreviewTabBody } from '@/features/threads/panel/preview/preview-tab-body'
import { ETabPage, tabPageOf } from '@/features/threads/panel/preview/tab-page'

import { closeShellTab, useShellPane } from './browser-shell'

export const chromeTabOf = (args: {
  tab: BrowserTab
  ports: PreviewPort[]
  loading: boolean
}): PreviewBrowserTab => {
  const url = currentUrlOf(args.tab)
  return {
    id: args.tab.id,
    title: titleOf({ url, title: args.tab.title }),
    url,
    status: previewPortForUrl({ url, ports: args.ports })?.status,
    loading: args.loading,
  }
}

export function BrowserTab(props: {
  sessionId: string
  ports: readonly PreviewPort[]
  loaded: boolean
}) {
  const { sessionId, loaded } = props
  const ports = useMemo(() => [...props.ports], [props.ports])
  const { state, update, syncStatus, retrySync } = usePreviewBrowser(sessionId)
  const { opened, loading } = useFrameRegistry()
  const tab = activeTabOf(state)
  const { shell, native, nativeEvents, run } = useShellPane({ sessionId, tabId: tab?.id ?? '' })
  const nativeStates = usePaneStates()
  const [refused, setRefused] = useState<PaneCommand | undefined>(undefined)
  const handleOpen = () => update(({ state: held }) => openTab({ state: held }))

  useEffect(() => {
    setRefused(undefined)
  }, [tab?.id])

  const syncNotice =
    syncStatus === 'error' ? (
      <div className="flex shrink-0 items-center gap-2 border-b bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">
          Tabs are saved on this device, but could not sync
        </span>
        <Button variant="ghost" size="row" onClick={retrySync}>
          Retry
        </Button>
      </div>
    ) : null

  if (tab === undefined) {
    return (
      <div className="flex h-full flex-col">
        {syncNotice}
        <Notice
          icon={<GlobeIcon />}
          title="No tabs open"
          description="Open a tab to browse the ports this session exposes."
          action={
            <Button variant="outline" size="sm" onClick={handleOpen}>
              New tab
            </Button>
          }
        />
      </div>
    )
  }

  const url = currentUrlOf(tab)
  const held = opened.has(liveKeyOf({ threadId: sessionId, tabId: tab.id }))
  const page = tabPageOf({ url, ports, loaded, held })
  const isLoading = (id: string) =>
    loading.has(liveKeyOf({ threadId: sessionId, tabId: id })) ||
    nativeStates.get(paneTargetIdOf({ threadId: sessionId, tabId: id }))?.loading === true
  const isNewTab = url === NEW_TAB_URL
  const nativeReady = shell && nativeEvents
  const awaiting = nativeReady && native !== undefined && native.url !== url
  const activeLoading = isNewTab
    ? false
    : nativeReady
      ? native === undefined || native.loading || awaiting
      : page.kind === ETabPage.Loading || isLoading(tab.id)
  const refusal = refused === undefined ? null : 'The browser did not accept that command.'
  const reflect = (command: PaneCommand) => {
    setRefused(undefined)
    void run(command).then((accepted) => {
      if (!accepted) setRefused(command)
    })
  }
  const change = (next: (heldTab: BrowserTab) => BrowserTab) =>
    update(({ state: heldState }) => updateTab({ state: heldState, id: tab.id, change: next }))
  const handleNavigate = (target: string) =>
    change((heldTab) => navigated({ tab: heldTab, url: target }))
  const handleAddress = (input: string) => {
    const target = resolveAddress({ input, currentUrl: url, ports, allowExternal: true })
    if (target !== null) handleNavigate(target)
  }
  const handleViewport = (viewport: Viewport) =>
    change((heldTab) => withViewport({ tab: heldTab, viewport }))
  const handleClose = (id: string) => {
    if (shell) closeShellTab({ sessionId, tabId: id })
    update(({ state: heldState }) => closeTab({ state: heldState, id }))
  }
  const handleReload = () => {
    if (shell) {
      reflect({ kind: 'reload' })
      return
    }
    change(reloaded)
  }
  const handleBack = () => {
    if (shell) {
      reflect({ kind: 'back' })
      return
    }
    change(steppedBack)
  }
  const handleForward = () => {
    if (shell) {
      reflect({ kind: 'forward' })
      return
    }
    change(steppedForward)
  }
  const handleStop = () => reflect({ kind: 'stop' })
  const handleRetryRefused = () => reflect(refused ?? { kind: 'reload' })

  return (
    <div className="flex h-full min-h-0 flex-col">
      {syncNotice}
      <PreviewBrowser
        tabs={state.tabs.map((heldTab) =>
          chromeTabOf({
            tab: heldTab,
            ports,
            loading: heldTab.id === tab.id ? activeLoading : isLoading(heldTab.id),
          }),
        )}
        activeId={tab.id}
        loading={activeLoading}
        onActivate={(id) => update(({ state: heldState }) => activateTab({ state: heldState, id }))}
        onClose={handleClose}
        onOpen={handleOpen}
        address={url === NEW_TAB_URL ? '' : url}
        canGoBack={nativeReady ? native?.canGoBack === true : canGoBack(tab)}
        canGoForward={nativeReady ? native?.canGoForward === true : canGoForward(tab)}
        canReload={shell ? !isNewTab : page.kind === ETabPage.Frame || page.kind === ETabPage.Held}
        onBack={handleBack}
        onForward={handleForward}
        onReload={handleReload}
        onStop={nativeReady ? handleStop : undefined}
        onRetry={shell ? handleRetryRefused : undefined}
        error={shell ? (native?.error ?? refusal) : null}
        onAddress={handleAddress}
        viewport={tab.viewport}
        onViewportChange={handleViewport}
      >
        <PreviewTabBody
          threadId={sessionId}
          tabId={tab.id}
          url={url}
          page={page}
          ports={ports}
          onNavigate={handleNavigate}
        />
      </PreviewBrowser>
    </div>
  )
}
