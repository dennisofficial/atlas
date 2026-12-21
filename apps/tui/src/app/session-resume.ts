import type { StreamSessionRow } from '@dltech/atlas-protocol'
import { useCallback, useRef } from 'react'

import { EExecutionLocation } from '@dltech/atlas-core'

import { archivedRowsOf, type ArchivedRow } from '../ui/archived-rows'
import type { ThreadRow } from '../ui/threads-model'
import { EMissedEnd, EOpenMode, resolveOpen, type OpenRequest } from './launch-flags'
import type { SessionArchiveApi } from './session-archive-api'

export const missedNoticeOf = (args: { open: OpenRequest; missed: EMissedEnd }): string => {
  if (args.missed === EMissedEnd.ResumeUnknown && args.open.mode === EOpenMode.Resume)
    return `no session matched --resume ${args.open.handle}`
  if (args.missed === EMissedEnd.LastArchived)
    return 'continued to the newest session: the one you last had open is archived'
  return 'continued to the newest session: the one you last had open is no longer listed'
}

export const archivedThreadRowOf = (row: ArchivedRow): ThreadRow => ({
  threadId: row.sessionId,
  label: row.label,
  titled: row.titled,
  updatedAt: row.updatedAt,
  active: false,
  location: EExecutionLocation.Cloud,
})

export const resumeToSession = (args: {
  rows: readonly StreamSessionRow[]
  next: readonly ThreadRow[]
  pendingOpen: OpenRequest | null | undefined
  lastSessionId: string | null
  archiveOf: () => SessionArchiveApi | null
  resumed: { current: boolean }
  onPick: (row: ThreadRow) => void
  onProblem: (reason: string) => void
}): void => {
  const { pendingOpen, onProblem } = args
  if (pendingOpen === null || pendingOpen === undefined || args.resumed.current) return
  if (pendingOpen.mode === EOpenMode.New) return
  if (args.rows.length === 0 && pendingOpen.mode !== EOpenMode.Resume) return
  args.resumed.current = true

  const resolved = resolveOpen({
    rows: args.rows,
    open: pendingOpen,
    lastSessionId: args.lastSessionId,
  })
  const archive = args.archiveOf()
  if (
    pendingOpen.mode === EOpenMode.Resume &&
    archive !== null &&
    !args.next.some((row) => row.threadId === resolved.row?.sessionId)
  ) {
    const handle = resolved.row?.sessionId ?? pendingOpen.handle
    void archive.sessionById(handle).then(
      (summary) => {
        if (archive !== args.archiveOf()) return
        const item = summary && archivedRowsOf([summary])[0]
        if (item) args.onPick(archivedThreadRowOf(item))
        else onProblem(missedNoticeOf({ open: pendingOpen, missed: EMissedEnd.ResumeUnknown }))
      },
      () => onProblem('could not load the requested session'),
    )
    return
  }
  if (resolved.missed !== null)
    onProblem(missedNoticeOf({ open: pendingOpen, missed: resolved.missed }))

  if (resolved.row === null) {
    if (resolved.missed === null) onProblem('no session to continue')
    return
  }

  const row = args.next.find((entry) => entry.threadId === resolved.row?.sessionId)
  if (row !== undefined) args.onPick(row)
}

export function useResumeTo(args: {
  pendingOpen: () => OpenRequest | null | undefined
  lastSessionId: () => string | null
  archive: () => SessionArchiveApi | null | undefined
  onPick: (row: ThreadRow) => void
  onProblem: (reason: string) => void
}): (step: { rows: readonly StreamSessionRow[]; next: readonly ThreadRow[] }) => void {
  const resumed = useRef(false)
  const argsRef = useRef(args)
  argsRef.current = args

  return useCallback(
    (step) =>
      resumeToSession({
        ...step,
        pendingOpen: argsRef.current.pendingOpen(),
        lastSessionId: argsRef.current.lastSessionId(),
        archiveOf: () => argsRef.current.archive() ?? null,
        resumed,
        onPick: argsRef.current.onPick,
        onProblem: argsRef.current.onProblem,
      }),
    [],
  )
}
