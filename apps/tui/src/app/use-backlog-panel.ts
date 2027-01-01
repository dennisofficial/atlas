import type { KeyEvent, ScrollBoxRenderable } from '@opentui/core'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { backlogGroupsOf, type BacklogGroup } from '@dltech/atlas-client/backlog'
import type { StreamConnection } from '@dltech/atlas-client/stream'
import type {
  BacklogItemSummary,
  BacklogListOutput,
  BacklogReadOutput,
  StreamSessionRow,
} from '@dltech/atlas-protocol'

import type { SessionApi } from './session-api'
import { useBacklogLoad } from './use-backlog-load'

export type BacklogSource = {
  connection: Pick<StreamConnection, 'followSessions'>
  sessionId: string
  row: Pick<StreamSessionRow, 'projectId'> | undefined
}

export enum EBacklogView {
  Loading = 'loading',
  NoProject = 'no-project',
  Failed = 'failed',
  List = 'list',
  Item = 'item',
}

export type BacklogView =
  | { kind: EBacklogView.Loading; number: number | null }
  | { kind: EBacklogView.NoProject }
  | { kind: EBacklogView.Failed; number: number | null; failure: string }
  | {
      kind: EBacklogView.List
      groups: readonly BacklogGroup[]
      items: readonly BacklogItemSummary[]
      total: number
      index: number
      failure: string | null
    }
  | ({ kind: EBacklogView.Item; failure: string | null } & BacklogReadOutput)

export type BacklogPanel = {
  open: boolean
  view: BacklogView
  handleOpen: () => void
  handlePick: (number: number) => void
  handleKey: (key: KeyEvent) => boolean
  attachScroll: (box: ScrollBoxRenderable | null) => void
}

const SCROLL_LINES = 2

const scrollAmountOf = (name: string): { amount: number; unit?: 'viewport' } | null => {
  if (name === 'up') return { amount: -SCROLL_LINES }
  if (name === 'down') return { amount: SCROLL_LINES }
  if (name === 'pageup') return { amount: -1, unit: 'viewport' }
  if (name === 'pagedown') return { amount: 1, unit: 'viewport' }
  return null
}

export function useBacklogPanel(args: {
  api: Pick<SessionApi, 'backlogList' | 'backlogRead' | 'sessionById'>
  source: BacklogSource
}): BacklogPanel {
  const { api } = args
  const { connection, sessionId, row } = args.source
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState<number | null>(null)
  const [number, setNumber] = useState<number | null>(null)
  const [revision, setRevision] = useState(0)
  const scroller = useRef<ScrollBoxRenderable | null>(null)

  const found = useBacklogLoad({
    key: open && row === undefined ? sessionId : null,
    revision,
    request: async () => ({ projectId: (await api.sessionById(sessionId))?.projectId ?? null }),
  })
  const projectId = row === undefined ? found.data?.projectId : row.projectId
  const key = open && typeof projectId === 'string' ? projectId : null

  const list = useBacklogLoad<BacklogListOutput>({
    key,
    revision,
    request: () => api.backlogList({ projectId: key ?? '' }),
  })
  const read = useBacklogLoad<BacklogReadOutput>({
    key: key === null || number === null ? null : `${key}#${number}`,
    revision,
    request: () => api.backlogRead({ projectId: key ?? '', number: number ?? 0 }),
  })

  const handleReload = useCallback(() => setRevision((count) => count + 1), [])

  useEffect(() => {
    if (key === null) return undefined
    const sessions = connection.followSessions()
    const stop = sessions.subscribeBacklogChanged?.((changed) => {
      if (changed === undefined || changed === key) handleReload()
    })
    return () => {
      stop?.()
      sessions.close()
    }
  }, [connection, handleReload, key])

  const groups = useMemo(() => backlogGroupsOf(list.data?.items ?? []), [list.data])
  const items = useMemo(() => groups.flatMap((group) => group.items), [groups])
  const index = Math.max(
    0,
    items.findIndex((item) => item.number === cursor),
  )

  const view = useMemo((): BacklogView => {
    if (projectId === null) return { kind: EBacklogView.NoProject }
    const load = number === null ? list : read
    const failure = found.failure ?? load.failure
    if (load.data === null) {
      return failure === null
        ? { kind: EBacklogView.Loading, number }
        : { kind: EBacklogView.Failed, number, failure }
    }
    if (number !== null && read.data !== null) {
      return { kind: EBacklogView.Item, ...read.data, failure }
    }
    const total = list.data?.total ?? items.length
    return { kind: EBacklogView.List, groups, items, total, index, failure }
  }, [found.failure, groups, index, items, list, number, projectId, read])

  const handleOpen = useCallback(() => {
    setCursor(null)
    setNumber(null)
    setOpen(true)
  }, [])

  const handlePick = useCallback((picked: number) => {
    setCursor(picked)
    setNumber(picked)
  }, [])

  const handleKey = useCallback(
    (pressed: KeyEvent): boolean => {
      if (!open) return false

      if (pressed.name === 'escape') {
        pressed.preventDefault()
        if (number === null) setOpen(false)
        else setNumber(null)
        return true
      }
      if (pressed.name === 'r' && 'failure' in view && view.failure !== null) {
        pressed.preventDefault()
        handleReload()
        return true
      }
      if (number !== null) {
        const scroll = scrollAmountOf(pressed.name)
        if (scroll === null) return false
        pressed.preventDefault()
        scroller.current?.scrollBy(scroll.amount, scroll.unit)
        return true
      }
      if (pressed.name === 'up' || pressed.name === 'down') {
        pressed.preventDefault()
        const next = items[index + (pressed.name === 'up' ? -1 : 1)]
        if (next !== undefined) setCursor(next.number)
        return true
      }
      if (pressed.name === 'return' || pressed.name === 'enter') {
        pressed.preventDefault()
        const picked = items[index]
        if (picked !== undefined) handlePick(picked.number)
        return true
      }
      return false
    },
    [handlePick, handleReload, index, items, number, open, view],
  )

  const attachScroll = useCallback((box: ScrollBoxRenderable | null) => {
    scroller.current = box
  }, [])

  return useMemo(
    () => ({ open, view, handleOpen, handlePick, handleKey, attachScroll }),
    [attachScroll, handleKey, handleOpen, handlePick, open, view],
  )
}
