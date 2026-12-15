import type { KeyEvent } from '@opentui/core'
import { useCallback, useRef, useState } from 'react'

import { archivedRowsOf, type ArchivedRow } from '../ui/archived-rows'
import {
  appendedArchivedOf,
  archivedRequestOf,
  hasMoreOf,
  movedArchivedIndex,
  nextCursorOf,
  type ArchivedCursor,
} from './archived-sessions-model'
import { ARCHIVED_PAGE_LIMIT, type SessionArchiveApi } from './session-archive-api'

export type ArchiveScope = { id: string; name: string }

export type ArchivedSessionsControl = {
  open: boolean
  query: string
  scope: ArchiveScope | null
  rows: readonly ArchivedRow[]
  index: number
  loading: boolean
  more: boolean
  failure: string | null
  handleOpen: () => void
  handleClose: () => void
  handleQuery: (query: string) => void
  handleMore: () => void
  handleScope: () => void
  commitsTarget: () => ArchiveScope | null
  handleRestore: (row: ArchivedRow) => void
  handlePick: (row: ArchivedRow) => void
  handleKey: (key: KeyEvent) => boolean
}

type Shown = {
  open: boolean
  scope: ArchiveScope | null
  rows: readonly ArchivedRow[]
  index: number
  loading: boolean
  more: boolean
  failure: string | null
}

const closed: Shown = {
  open: false,
  scope: null,
  rows: [],
  index: 0,
  loading: false,
  more: false,
  failure: null,
}

export function useArchivedSessions(args: {
  api: SessionArchiveApi | null
  projectsOf: () => readonly ArchiveScope[]
  onProblem: (reason: string) => void
  onPick: (row: ArchivedRow) => void
}): ArchivedSessionsControl {
  const [state, setState] = useState<Shown>(closed)
  const [query, setQuery] = useState('')
  const cursor = useRef<ArchivedCursor | null>(null)
  const search = useRef('')
  const scope = useRef<ArchiveScope | null>(null)
  const sequence = useRef(0)
  const argsRef = useRef(args)
  argsRef.current = args

  const load = useCallback((request: { search: string; cursor: ArchivedCursor | null }) => {
    const api = argsRef.current.api
    if (api === null) {
      setState((held) => ({ ...held, loading: false, failure: 'archived sessions are not ready' }))
      return
    }
    const run = sequence.current + 1
    sequence.current = run
    setState((held) => ({ ...held, loading: true, failure: null }))
    api
      .searchArchived(
        archivedRequestOf({
          search: request.search,
          projectId: scope.current?.id ?? null,
          cursor: request.cursor,
        }),
      )
      .then(
        (sessions) => {
          if (sequence.current !== run) return
          const page = archivedRowsOf(sessions)
          cursor.current = nextCursorOf(page)
          const more = hasMoreOf({ count: page.length, limit: ARCHIVED_PAGE_LIMIT })
          setState((held) => {
            const rows = request.cursor === null ? page : appendedArchivedOf(held.rows, page)
            return {
              ...held,
              rows,
              loading: false,
              more,
              index: Math.min(held.index, Math.max(0, rows.length - 1)),
            }
          })
        },
        () => {
          if (sequence.current !== run) return
          setState((held) => ({
            ...held,
            loading: false,
            failure: 'could not search archived sessions',
          }))
        },
      )
  }, [])

  const handleOpen = useCallback(() => {
    cursor.current = null
    search.current = ''
    scope.current = null
    setQuery('')
    setState({ ...closed, open: true })
    load({ search: '', cursor: null })
  }, [load])

  const handleClose = useCallback(() => {
    sequence.current += 1
    setState(closed)
  }, [])

  const handleQuery = useCallback(
    (value: string) => {
      setQuery(value)
      search.current = value
      cursor.current = null
      setState((held) => ({ ...held, index: 0, rows: [], more: false }))
      load({ search: value, cursor: null })
    },
    [load],
  )

  const handleMore = useCallback(() => {
    if (state.loading || !state.more) return
    load({ search: search.current, cursor: cursor.current })
  }, [load, state.loading, state.more])

  const handleScope = useCallback(() => {
    const projects = argsRef.current.projectsOf()
    if (projects.length === 0) {
      argsRef.current.onProblem('there are no projects to scope the archive to')
      return
    }
    const at =
      scope.current === null ? -1 : projects.findIndex((entry) => entry.id === scope.current?.id)
    const next = projects[at + 1] ?? null
    scope.current = next
    cursor.current = null
    setState((held) => ({ ...held, scope: next, rows: [], index: 0 }))
    load({ search: search.current, cursor: null })
  }, [load])

  const commitsTarget = useCallback((): ArchiveScope | null => {
    const scoped = scope.current
    if (scoped !== null) return scoped
    const row = state.rows[state.index]
    const projectId = row?.projectId ?? null
    if (projectId === null) return null
    return argsRef.current.projectsOf().find((entry) => entry.id === projectId) ?? null
  }, [state.index, state.rows])

  const handleRestore = useCallback((row: ArchivedRow) => {
    const api = argsRef.current.api
    if (api === null) return
    void api.restore(row.sessionId).then(
      () => {
        setState((held) => {
          const rows = held.rows.filter((entry) => entry.sessionId !== row.sessionId)
          return { ...held, rows, index: Math.min(held.index, Math.max(0, rows.length - 1)) }
        })
      },
      () => argsRef.current.onProblem('could not restore the session'),
    )
  }, [])

  const handlePick = useCallback((row: ArchivedRow) => {
    argsRef.current.onPick(row)
  }, [])

  const handleKey = useCallback(
    (key: KeyEvent): boolean => {
      if (!state.open) return false

      if (key.name === 'escape') {
        handleClose()
        return true
      }

      if (key.name === 'down' || key.name === 'up') {
        setState((held) => ({
          ...held,
          index: movedArchivedIndex({
            index: held.index,
            count: held.rows.length,
            delta: key.name === 'down' ? 1 : -1,
          }),
        }))
        return true
      }

      if (key.name === 'return') {
        const row = state.rows[state.index]
        if (row !== undefined) handlePick(row)
        return true
      }

      if (key.ctrl === true && key.name === 'j') {
        handleMore()
        return true
      }

      if (key.ctrl === true && key.name === 'p') {
        handleScope()
        return true
      }

      if (key.ctrl === true && key.name === 'u') {
        const row = state.rows[state.index]
        if (row !== undefined) handleRestore(row)
        return true
      }

      return false
    },
    [
      handleClose,
      handleMore,
      handlePick,
      handleRestore,
      handleScope,
      state.index,
      state.open,
      state.rows,
    ],
  )

  return {
    open: state.open,
    query,
    scope: state.scope,
    rows: state.rows,
    index: state.index,
    loading: state.loading,
    more: state.more,
    failure: state.failure,
    handleOpen,
    handleClose,
    handleQuery,
    handleMore,
    handleScope,
    commitsTarget,
    handleRestore,
    handlePick,
    handleKey,
  }
}
