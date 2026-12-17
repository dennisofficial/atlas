'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { GlobeIcon } from 'lucide-react'

import {
  PreviewBrowser,
  type PreviewBrowserTab,
  type PreviewPort,
  type Viewport,
} from '@dltech/atlas-ui/ai/preview-browser'
import { Notice } from '@dltech/atlas-ui/ai/notice'
import { Button } from '@dltech/atlas-ui/components/button'

import { focusDesktopHost } from '@/features/desktop/desktop-controls-bridge'
import {
  activeTabOf,
  canGoBack,
  canGoForward,
  currentUrlOf,
  NEW_TAB_URL,
  updateTab,
  withViewport,
  type BrowserTab as HeldBrowserTab,
} from '@/features/threads/data/preview-browser/browser-model'
import { liveKeyOf } from '@/features/threads/data/preview-browser/live-tabs'
import { titleOf } from '@/features/threads/data/preview-browser/tab-title'
import { usePreviewBrowser } from '@/features/threads/data/preview-browser/use-preview-browser'
import { previewPortForUrl } from '@/features/threads/data/preview-ports'
import { useFrameRegistry } from '@/features/threads/panel/preview/frame-registry'
import { paneTargetIdOf } from '@/features/threads/panel/preview/desktop/pane-target'
import {
  usePaneStates,
  type PaneStateRecord,
} from '@/features/threads/panel/preview/desktop/pane-state'
import { PreviewTabBody } from '@/features/threads/panel/preview/preview-tab-body'
import { ETabPage, tabPageOf } from '@/features/threads/panel/preview/tab-page'

import { BrowserControl } from './browser-control'
import { BrowserFind } from './browser-find'
import { ProfileAddress } from './profile-address'
import { ProfileSwitcher } from './profile-switcher'
import type { ProfileControls } from './profile-types'
import { useShellPane } from './browser-shell'
import { useBrowserCommands } from './use-browser-commands'
import { useBrowserEscape } from './use-browser-escape'
import { useBrowserFind } from './use-browser-find'
import { useBrowserShortcuts } from './use-browser-shortcuts'

type FocusIntent = { id: string | undefined; nonce: number; seen: PaneStateRecord | undefined }

export const chromeTabOf = (args: {
  tab: HeldBrowserTab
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
  controls?: ProfileControls
}) {
  const { sessionId, loaded, controls } = props
  const ports = useMemo(() => [...props.ports], [props.ports])
  const { state, update, syncStatus, retrySync } = usePreviewBrowser(sessionId)
  const { opened, loading } = useFrameRegistry()
  const tab = activeTabOf(state)
  const { shell, native, nativeEvents, run } = useShellPane({ sessionId, tabId: tab?.id ?? '' })
  const nativeStates = usePaneStates()
  const root = useRef<HTMLDivElement | null>(null)
  const addressInput = useRef<HTMLInputElement | null>(null)
  const [focusIntent, setFocusIntent] = useState<FocusIntent | undefined>(undefined)
  const [emptyFocus, setEmptyFocus] = useState(0)
  const intentNonce = useRef(0)
  const focusedNonce = useRef(0)
  const emptyFocusedNonce = useRef(0)
  const newTabButton = useRef<HTMLButtonElement | null>(null)
  const requestFocus = (id: string | undefined) => {
    intentNonce.current += 1
    setFocusIntent({
      id,
      nonce: intentNonce.current,
      seen: id === undefined ? undefined : nativeStates.get(paneIdOf(id) ?? ''),
    })
  }
  const focusEmptyNotice = () => {
    void focusDesktopHost(window).then(() => setEmptyFocus((held) => held + 1))
  }
  const commands = useBrowserCommands({
    sessionId,
    tab,
    ports,
    shell,
    update,
    run,
    onNavigate: () => requestFocus(state.activeId),
    onClosed: ({ activeId }) => {
      if (activeId === undefined) {
        focusEmptyNotice()
        return
      }
      requestFocus(activeId)
    },
  })
  const paneIdOf = (id: string | undefined) =>
    id === undefined ? undefined : paneTargetIdOf({ threadId: sessionId, tabId: id })
  const findEnabled = shell && tab !== undefined && currentUrlOf(tab) !== NEW_TAB_URL
  const find = useBrowserFind({ paneId: paneIdOf(tab?.id), enabled: findEnabled, run })
  const activate = (id: string) => {
    commands.activate(id)
    requestFocus(id)
  }
  const shortcutCommands = { ...commands, activate }

  useBrowserShortcuts({
    rootRef: root,
    activePaneId: () => paneIdOf(state.activeId),
    context: {
      tabs: state.tabs,
      activeId: state.activeId,
      commands: shortcutCommands,
      find: find.intent,
    },
  })

  useEffect(() => {
    if (focusIntent === undefined) return
    if (focusIntent.nonce === focusedNonce.current) return
    if (!shell || !nativeEvents) return
    const id = focusIntent.id ?? state.activeId
    if (id === undefined || id !== state.activeId) return
    const pane = paneIdOf(id)
    if (pane === undefined) return
    const record = nativeStates.get(pane)
    if (record === undefined || record === focusIntent.seen) return
    focusedNonce.current = focusIntent.nonce
    void run({ kind: 'focus' })
  }, [focusIntent, nativeEvents, nativeStates, run, shell, state.activeId])

  useEffect(() => {
    if (commands.addressFocus === 0) return
    const input = addressInput.current
    if (input === null) return
    input.focus()
    input.select()
  }, [commands.addressFocus])

  useEffect(() => {
    if (emptyFocus === 0 || emptyFocus === emptyFocusedNonce.current || tab !== undefined) return
    emptyFocusedNonce.current = emptyFocus
    newTabButton.current?.focus()
  }, [emptyFocus, tab])

  const url = tab === undefined ? NEW_TAB_URL : currentUrlOf(tab)
  const held = tab !== undefined && opened.has(liveKeyOf({ threadId: sessionId, tabId: tab.id }))
  const page = tabPageOf({ url, ports, loaded, held })
  const isNewTab = url === NEW_TAB_URL
  const isLoading = (id: string) =>
    loading.has(liveKeyOf({ threadId: sessionId, tabId: id })) ||
    nativeStates.get(paneTargetIdOf({ threadId: sessionId, tabId: id }))?.loading === true
  const nativeReady = shell && nativeEvents
  const activeLoading =
    tab === undefined || isNewTab
      ? false
      : nativeReady
        ? native === undefined || native.loading
        : page.kind === ETabPage.Loading || isLoading(tab.id)

  useBrowserEscape({
    rootRef: root,
    enabled: nativeReady && activeLoading,
    activeId: tab?.id,
    onStop: commands.stop,
  })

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
      <div ref={root} className="flex h-full flex-col">
        {syncNotice}
        <Notice
          icon={<GlobeIcon />}
          title="No tabs open"
          description={
            controls
              ? 'Open a tab to search the web or preview a service.'
              : 'Open a tab to browse the ports this session exposes.'
          }
          action={
            <Button ref={newTabButton} variant="outline" size="sm" onClick={commands.open}>
              New tab
            </Button>
          }
        />
      </div>
    )
  }

  const change = (next: (heldTab: HeldBrowserTab) => HeldBrowserTab) =>
    update(({ state: heldState }) => updateTab({ state: heldState, id: tab.id, change: next }))
  const handleViewport = (viewport: Viewport) =>
    change((heldTab) => withViewport({ tab: heldTab, viewport }))

  return (
    <div ref={root} className="flex h-full min-h-0 flex-col">
      {syncNotice}
      <PreviewBrowser
        tabAction={
          <>
            <BrowserControl paneId={paneIdOf(tab.id)} />
            {controls && <ProfileSwitcher controls={controls} />}
          </>
        }
        addressBar={
          controls && (
            <ProfileAddress
              key={`${tab.id}|${url}`}
              controls={controls}
              address={isNewTab ? '' : url}
              title={titleOf({ url, title: tab.title })}
              ports={ports}
              inputRef={addressInput}
              onNavigate={commands.navigate}
            />
          )
        }
        tabs={state.tabs.map((heldTab) =>
          chromeTabOf({
            tab: heldTab,
            ports,
            loading: heldTab.id === tab.id ? activeLoading : isLoading(heldTab.id),
          }),
        )}
        activeId={tab.id}
        loading={activeLoading}
        onActivate={activate}
        onClose={commands.close}
        onOpen={commands.open}
        address={url === NEW_TAB_URL ? '' : url}
        canGoBack={nativeReady ? native?.canGoBack === true : canGoBack(tab)}
        canGoForward={nativeReady ? native?.canGoForward === true : canGoForward(tab)}
        canReload={shell ? !isNewTab : page.kind === ETabPage.Frame || page.kind === ETabPage.Held}
        onBack={commands.back}
        onForward={commands.forward}
        onReload={commands.reload}
        onStop={nativeReady ? commands.stop : undefined}
        onRetry={shell ? commands.retryRefused : undefined}
        error={shell ? (native?.error ?? commands.refusal) : null}
        onAddress={commands.navigate}
        viewport={tab.viewport}
        onViewportChange={handleViewport}
        addressInputRef={addressInput}
        toolbarExtra={
          findEnabled && find.open ? (
            <BrowserFind
              query={find.query}
              result={find.result}
              focusNonce={find.focusNonce}
              onQuery={find.changeQuery}
              onNext={() => find.next(true)}
              onPrevious={() => find.next(false)}
              onClose={find.closeFind}
            />
          ) : null
        }
      >
        <PreviewTabBody
          threadId={sessionId}
          profileId={controls?.profileId}
          tabId={tab.id}
          url={url}
          page={page}
          ports={ports}
          onNavigate={commands.navigate}
        />
      </PreviewBrowser>
    </div>
  )
}
