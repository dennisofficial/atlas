'use client'

import { useCallback, useMemo, useRef } from 'react'

import type { TerminalReadOutput } from '@dltech/atlas-protocol'
import { ETerminalConnection } from '@dltech/atlas-ui/ai/terminal-states'
import type { TerminalScreenHandle, TerminalSize } from '@dltech/atlas-ui/ai/terminal-screen'

import { api, cloudCall } from '@/lib/api-client'

import { usePodHold } from '../data/use-pod-hold'
import { usePodWake } from '../data/use-pod-wake'
import { podAttached } from '../data/pod-attachment'
import { useSessionPaneValue } from '../panel/pane-value'
import { PodDisconnected } from '../panel/pod-disconnected'
import { usePodWakingLine } from '../panel/use-pod-waking-line'
import { terminalTransport, type TerminalTransportOf } from './terminal-api'
import {
  TerminalEmptyBody,
  TerminalEndedBody,
  TerminalFailedBody,
  TerminalScreens,
} from './terminal-bodies'
import { type PendingFrame, useTerminalConnection } from './terminal-connection'
import {
  ETerminalTabState,
  activeTab,
  advanceCursor,
  applyExit,
  applyLost,
  canOpen,
  closeTab,
  cursorOf,
  isLiveTab,
  outputSliceOf,
  renameTab,
  selectTab,
} from './terminal-model'
import { TerminalProblemBar, TerminalStatusBar } from './terminal-status'
import { TerminalStrip } from './terminal-strip'
import { bytesOf, type TerminalTransportArgs } from './terminal-transport'
import { useTerminalStore, useTerminals } from './terminals-store'

const DEFAULT_SIZE = { cols: 80, rows: 24 }

const requestWake = (sessionId: string) => cloudCall(api.sessions.wake.mutate({ sessionId }))

export function TerminalTab(props: { transportOf?: TerminalTransportOf } = {}) {
  const { sessionId, status, checkouts } = useSessionPaneValue()
  const transportOf = props.transportOf ?? terminalTransport
  const store = useTerminalStore(sessionId)
  const snapshot = useTerminals(sessionId)
  const attached = podAttached(status)
  usePodHold({ sessionId, active: attached })
  const {
    state: wakeState,
    message: wakeMessage,
    wakePod,
  } = usePodWake({
    sessionId,
    live: attached,
    wake: () => requestWake(sessionId).then(() => undefined),
  })
  const wakingLine = usePodWakingLine()

  const screens = useRef(new Map<string, TerminalScreenHandle>())
  const pending = useRef(new Map<string, PendingFrame[]>())
  const replayed = useRef(new Set<string>())
  const cwdMemory = useRef(new Map<string, string>())

  const cwd = useMemo(() => {
    const primary = checkouts.primary
    if (primary === null) return undefined
    const repo = checkouts.repos.find((entry) => entry.repo === primary.repo)
    return (
      repo?.branches.find((branch) => branch.name === primary.branch)?.worktreePath ?? undefined
    )
  }, [checkouts])

  const cwdOf = useCallback((terminalId: string) => cwdMemory.current.get(terminalId) ?? cwd, [cwd])

  const write = useCallback(
    (frame: PendingFrame) => {
      const visible = outputSliceOf({
        offset: frame.offset,
        data: frame.data,
        cursor: cursorOf(store.cursors, frame.terminalId),
      })
      if (visible !== undefined) screens.current.get(frame.terminalId)?.write(visible)
      advanceCursor(store.cursors, frame.terminalId, frame.offset + frame.data.length)
    },
    [store],
  )

  const buffer = useCallback((frame: PendingFrame) => {
    const list = pending.current.get(frame.terminalId) ?? []
    list.push(frame)
    pending.current.set(frame.terminalId, list)
  }, [])

  const cursorsNow = useCallback(
    () =>
      store
        .snapshot()
        .tabs.filter(isLiveTab)
        .map((tab) => ({
          terminalId: tab.row.terminalId,
          offset: cursorOf(store.cursors, tab.row.terminalId),
        })),
    [store],
  )

  const handleOutput = useCallback(
    (frame: PendingFrame) => {
      if (!replayed.current.has(frame.terminalId)) {
        buffer(frame)
        return
      }
      write(frame)
    },
    [buffer, write],
  )

  const handleExit = useCallback(
    (frame: { terminalId: string; exitCode: number | null; signal: string | null }) =>
      store.update((state) => applyExit(state, frame)),
    [store],
  )

  const handleLost = useCallback(
    (terminalId: string) => store.update((state) => applyLost(state, terminalId)),
    [store],
  )

  const { transport, refresh } = useTerminalConnection({
    live: attached,
    sessionId,
    transportOf,
    store,
    link: snapshot.link,
    cwdOf,
    cursors: cursorsNow,
    onOutput: handleOutput,
    onExit: handleExit,
    onLost: handleLost,
  })

  const handleNew = useCallback(() => {
    const active = transport.current
    if (active === undefined || !canOpen(store.snapshot())) return
    void active.open({ ...DEFAULT_SIZE, cwd }).then(
      (result) => {
        if (result.state !== 'open') return
        if (cwd !== undefined) cwdMemory.current.set(result.terminalId, cwd)
        void refresh()
      },
      () => undefined,
    )
  }, [cwd, refresh, store, transport])

  const handleSelect = useCallback(
    (terminalId: string) => store.update((state) => selectTab(state, terminalId)),
    [store],
  )

  const handleClose = useCallback(
    (terminalId: string) => {
      store.update((state) => closeTab(state, terminalId))
      screens.current.delete(terminalId)
      pending.current.delete(terminalId)
      replayed.current.delete(terminalId)
      store.cursors.delete(terminalId)
      const active = transport.current
      if (active === undefined) return
      void active.close(terminalId).then(
        () => refresh(),
        () => refresh(),
      )
    },
    [refresh, store, transport],
  )

  const handleRename = useCallback(
    (terminalId: string, name: string) => {
      store.update((state) => renameTab(state, terminalId, name))
      const active = transport.current
      if (active === undefined) return
      void active.rename(terminalId, name).then(
        () => refresh(),
        () => refresh(),
      )
    },
    [refresh, store, transport],
  )

  const handleRegister = useCallback((terminalId: string, handle: TerminalScreenHandle | null) => {
    if (handle === null) screens.current.delete(terminalId)
    else screens.current.set(terminalId, handle)
  }, [])

  const finishReplay = useCallback(
    (terminalId: string, result: TerminalReadOutput | undefined) => {
      if (result !== undefined) {
        const data = bytesOf(result.data)
        if (data.length > 0) screens.current.get(terminalId)?.write(data)
        advanceCursor(store.cursors, terminalId, result.offset + data.length)
      }
      replayed.current.add(terminalId)
      const buffered = pending.current.get(terminalId) ?? []
      pending.current.delete(terminalId)
      for (const frame of buffered) write(frame)
    },
    [store, write],
  )

  const handleScreenReady = useCallback(
    (terminalId: string) => {
      const active = transport.current
      if (active === undefined) return
      replayed.current.delete(terminalId)
      store.cursors.delete(terminalId)
      void active.read(terminalId, 0).then(
        (result) => finishReplay(terminalId, result),
        () => finishReplay(terminalId, undefined),
      )
    },
    [finishReplay, store, transport],
  )

  const handleData = useCallback(
    (terminalId: string, data: string) => transport.current?.write(terminalId, data),
    [transport],
  )

  const handleResize = useCallback(
    (terminalId: string, size: TerminalSize) => {
      transport.current?.resize(terminalId, size.cols, size.rows)
    },
    [transport],
  )

  if (!attached || snapshot.link === ETerminalConnection.Disconnected) {
    return (
      <PodDisconnected
        tab="Terminal"
        state={wakeState}
        message={wakeMessage}
        wakingLine={wakingLine}
        onWake={wakePod}
      />
    )
  }

  const active = activeTab(snapshot)
  const liveTabs = snapshot.tabs.filter(isLiveTab)
  const screenVisible = active !== undefined && isLiveTab(active)

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      {snapshot.tabs.length > 0 ? (
        <TerminalStrip
          tabs={snapshot.tabs}
          activeId={snapshot.activeId}
          canCreate={canOpen(snapshot)}
          onSelect={handleSelect}
          onClose={handleClose}
          onRename={handleRename}
          onNew={handleNew}
        />
      ) : null}
      <div className="flex min-h-0 flex-1 flex-col">
        {snapshot.tabs.length === 0 ? (
          <TerminalEmptyBody onCreate={handleNew} />
        ) : (
          <>
            <div
              className={
                screenVisible ? 'flex min-h-0 flex-1 flex-col' : 'hidden min-h-0 flex-1 flex-col'
              }
            >
              <TerminalScreens
                tabs={liveTabs}
                activeId={screenVisible ? snapshot.activeId : undefined}
                register={handleRegister}
                onReady={handleScreenReady}
                onData={handleData}
                onResize={handleResize}
              />
            </div>
            {active === undefined || screenVisible ? null : active.state ===
              ETerminalTabState.Failed ? (
              <TerminalFailedBody tab={active} onClose={() => handleClose(active.row.terminalId)} />
            ) : (
              <TerminalEndedBody tab={active} onClose={() => handleClose(active.row.terminalId)} />
            )}
          </>
        )}
      </div>
      {snapshot.problem === undefined ? null : <TerminalProblemBar problem={snapshot.problem} />}
      <TerminalStatusBar tab={active} count={snapshot.tabs.length} />
    </div>
  )
}

export type TerminalTabProps = Parameters<typeof TerminalTab>[0]
export type { TerminalTransportArgs }
