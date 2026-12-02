'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { focusDesktopHost } from '@/features/desktop/desktop-controls-bridge'
import type { PaneCommand } from '@/features/threads/panel/preview/desktop/pane-command'
import { watchPaneEvents } from '@/features/threads/panel/preview/desktop/pane-bridge'

export type BrowserFindResult = {
  activeMatchOrdinal: number
  matches: number
  finalUpdate: boolean
}

export type BrowserFind = {
  open: boolean
  query: string
  result: BrowserFindResult | undefined
  focusNonce: number
  openFind: () => void
  closeFind: () => void
  changeQuery: (text: string) => void
  next: (forward: boolean) => void
  intent: (args: { forward: boolean; next: boolean }) => void
}

type Runner = (command: PaneCommand) => Promise<boolean>

type FindState = {
  owner: string
  open: boolean
  query: string
  result: BrowserFindResult | undefined
}

const closedState = (owner: string): FindState => ({
  owner,
  open: false,
  query: '',
  result: undefined,
})

const ownerOf = (args: { paneId: string | undefined; enabled: boolean }): string =>
  `${args.paneId ?? ''}|${args.enabled ? 'shown' : 'hidden'}`

export function useBrowserFind(args: {
  paneId: string | undefined
  enabled: boolean
  run: Runner
}): BrowserFind {
  const owner = ownerOf(args)
  const [held, setHeld] = useState<FindState>(() => closedState(owner))
  const [focusNonce, setFocusNonce] = useState(0)
  const state = useRef(held)
  const live = useRef({ owner, paneId: args.paneId, enabled: args.enabled, run: args.run })
  const routed = useRef<{ owner: string; run: Runner } | undefined>(undefined)

  const commit = useCallback((next: FindState) => {
    state.current = next
    setHeld(next)
  }, [])

  const current = useCallback(
    (): FindState =>
      state.current.owner === live.current.owner ? state.current : closedState(live.current.owner),
    [],
  )

  useEffect(() => {
    live.current = { owner, paneId: args.paneId, enabled: args.enabled, run: args.run }
  })

  useEffect(() => {
    if (state.current.owner !== owner) commit(closedState(owner))
    return () => {
      const active = routed.current
      if (active === undefined || active.owner !== owner) return
      routed.current = undefined
      void active.run({ kind: 'stopFind' })
    }
  }, [commit, owner])

  useEffect(
    () =>
      watchPaneEvents({
        host: window,
        onEvent: (event) => {
          if (event.kind !== 'find-result') return
          const shown = state.current
          if (shown.owner !== live.current.owner) return
          if (event.id !== live.current.paneId) return
          if (event.text !== shown.query) return
          commit({
            ...shown,
            result: {
              activeMatchOrdinal: event.activeMatchOrdinal,
              matches: event.matches,
              finalUpdate: event.finalUpdate,
            },
          })
        },
      }),
    [commit],
  )

  const send = useCallback(
    (text: string) => {
      const shown = current()
      const run = live.current.run
      if (text === '') {
        routed.current = undefined
        commit({ ...shown, result: undefined })
        void run({ kind: 'stopFind' })
        return
      }
      routed.current = { owner: shown.owner, run }
      commit({ ...shown, result: undefined })
      void run({ kind: 'find', text, forward: true, next: false })
    },
    [commit, current],
  )

  const openFind = useCallback(() => {
    if (!live.current.enabled) return
    const owner = live.current.owner
    void focusDesktopHost(window).then(() => {
      if (live.current.owner !== owner || !live.current.enabled) return
      const shown = current()
      commit({ ...shown, open: true })
      setFocusNonce((kept) => kept + 1)
      if (shown.query !== '') send(shown.query)
    })
  }, [commit, current, send])

  const changeQuery = useCallback(
    (text: string) => {
      const shown = current()
      commit({ ...shown, query: text })
      send(text)
    },
    [commit, current, send],
  )

  const next = useCallback(
    (forward: boolean) => {
      const shown = current()
      if (shown.query === '') {
        openFind()
        return
      }
      const run = live.current.run
      routed.current = { owner: shown.owner, run }
      commit({ ...shown, result: undefined })
      void run({ kind: 'find', text: shown.query, forward, next: true })
    },
    [commit, current, openFind],
  )

  const closeFind = useCallback(() => {
    const shown = current()
    const run = live.current.run
    routed.current = undefined
    commit({ ...shown, open: false, query: '', result: undefined })
    void run({ kind: 'stopFind' })
    void run({ kind: 'focus' })
  }, [commit, current])

  const intent = useCallback(
    (step: { forward: boolean; next: boolean }) => {
      if (step.next) next(step.forward)
      else openFind()
    },
    [next, openFind],
  )

  const view = state.current.owner === owner ? state.current : closedState(owner)

  return {
    open: view.open,
    query: view.query,
    result: view.result,
    focusNonce,
    openFind,
    closeFind,
    changeQuery,
    next,
    intent,
  }
}
