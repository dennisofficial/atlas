import type { KeyEvent } from '@opentui/core'
import { useCallback, useRef, useState } from 'react'

import { commitRowsOf, movedCommitIndex, type CommitRow } from './project-commits-model'
import type { ProjectCommitsReply, SessionProjectsApi } from './session-projects-api'

export type ProjectCommitsControl = {
  open: boolean
  projectName: string
  rows: readonly CommitRow[]
  index: number
  loading: boolean
  compareUrl: string | null
  failure: string | null
  handleOpen: (args: { projectId: string; projectName: string }) => void
  handleClose: () => void
  handleKey: (key: KeyEvent) => boolean
  handlePick: (row: CommitRow) => void
  handleOpenAll: () => void
}

type Shown = {
  open: boolean
  projectId: string | null
  projectName: string
  rows: readonly CommitRow[]
  index: number
  loading: boolean
  compareUrl: string | null
  failure: string | null
}

const closed: Shown = {
  open: false,
  projectId: null,
  projectName: '',
  rows: [],
  index: 0,
  loading: false,
  compareUrl: null,
  failure: null,
}

export function useProjectCommits(args: {
  api: Pick<SessionProjectsApi, 'recentCommits'> | null
  openUrl: (url: string) => void
  now: () => number
}): ProjectCommitsControl {
  const [state, setState] = useState<Shown>(closed)
  const cache = useRef<Map<string, ProjectCommitsReply>>(new Map())
  const sequence = useRef(0)
  const argsRef = useRef(args)
  argsRef.current = args

  const show = useCallback((projectId: string, projectName: string) => {
    const reply = cache.current.get(projectId)
    if (reply === undefined) return
    setState({
      open: true,
      projectId,
      projectName,
      rows: commitRowsOf({ commits: reply.commits, now: argsRef.current.now() }),
      index: 0,
      loading: false,
      compareUrl: reply.url,
      failure: null,
    })
  }, [])

  const handleOpen = useCallback(
    (target: { projectId: string; projectName: string }) => {
      const api = argsRef.current.api
      if (api === null) return
      const held = cache.current.get(target.projectId)
      if (held !== undefined) {
        show(target.projectId, target.projectName)
        return
      }
      const run = sequence.current + 1
      sequence.current = run
      setState({
        ...closed,
        open: true,
        projectId: target.projectId,
        projectName: target.projectName,
        loading: true,
      })
      void api.recentCommits({ projectId: target.projectId }).then(
        (reply) => {
          if (sequence.current !== run) return
          cache.current.set(target.projectId, reply)
          const rows = commitRowsOf({ commits: reply.commits, now: argsRef.current.now() })
          setState({
            open: true,
            projectId: target.projectId,
            projectName: target.projectName,
            rows,
            index: 0,
            loading: false,
            compareUrl: reply.url,
            failure: null,
          })
        },
        () => {
          if (sequence.current !== run) return
          setState((current) => ({
            ...current,
            loading: false,
            failure: 'could not read the recent commits',
          }))
        },
      )
    },
    [show],
  )

  const handleClose = useCallback(() => {
    sequence.current += 1
    setState(closed)
  }, [])

  const handlePick = useCallback((row: CommitRow) => {
    argsRef.current.openUrl(row.url)
  }, [])

  const handleOpenAll = useCallback(() => {
    const url = state.compareUrl
    if (url !== null) argsRef.current.openUrl(url)
  }, [state.compareUrl])

  const handleKey = useCallback(
    (key: KeyEvent): boolean => {
      if (!state.open) return false
      if (key.name === 'escape') {
        handleClose()
        return true
      }
      if (key.name === 'down' || key.name === 'up') {
        setState((current) => ({
          ...current,
          index: movedCommitIndex({
            index: current.index,
            count: current.rows.length,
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
      if (key.name === 'g') {
        handleOpenAll()
        return true
      }
      return false
    },
    [handleClose, handleOpenAll, handlePick, state.index, state.open, state.rows],
  )

  return {
    open: state.open,
    projectName: state.projectName,
    rows: state.rows,
    index: state.index,
    loading: state.loading,
    compareUrl: state.compareUrl,
    failure: state.failure,
    handleOpen,
    handleClose,
    handleKey,
    handlePick,
    handleOpenAll,
  }
}
