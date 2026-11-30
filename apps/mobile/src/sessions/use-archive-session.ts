import { usePathname } from 'expo-router'
import { useEffect, useState } from 'react'

import { useAuth } from '../auth/auth-provider'
import { applyNavigation } from '../navigation/apply-navigation'
import { archiveOutcomeOf } from './archive-action'
import {
  archiveUndoOf,
  type IArchiveUndo,
  undoAfterRestoreOf,
  undoRemainingMsOf,
} from './archive-undo'
import type { ISessionEntry } from './session-groups'
import { selectedSessionStore, useSelectedSession } from './selected-session'
import type { TSetArchiveOverride } from './use-sessions'

export type THandleArchive = (args: { entry: ISessionEntry; archived: boolean }) => Promise<void>

export type TArchiveUndo = IArchiveUndo<ISessionEntry>

export const useArchiveSession = ({
  setArchiveOverride,
  reload,
  onReopen,
}: {
  setArchiveOverride: TSetArchiveOverride
  reload: () => Promise<void>
  onReopen: (entry: ISessionEntry) => void
}): {
  handleArchive: THandleArchive
  handleUndo: () => void
  failure: string | null
  undo: TArchiveUndo | null
} => {
  const { api } = useAuth()
  const pathname = usePathname()
  const selectedId = useSelectedSession()
  const [failure, setFailure] = useState<string | null>(null)
  const [undo, setUndo] = useState<TArchiveUndo | null>(null)

  useEffect(() => {
    if (undo === null) return undefined
    const timer = setTimeout(
      () => setUndo((current) => (current === undo ? null : current)),
      undoRemainingMsOf({ undo, now: Date.now() }),
    )
    return () => clearTimeout(timer)
  }, [undo])

  const persist = async ({
    entry,
    archived,
  }: {
    entry: ISessionEntry
    archived: boolean
  }): Promise<boolean> => {
    if (api === undefined) return false
    setFailure(null)
    setArchiveOverride({
      sessionId: entry.id,
      archivedAt: archived ? new Date().toISOString() : null,
    })
    try {
      await api.sessions.archive.mutate({ sessionId: entry.id, archived })
    } catch {
      setArchiveOverride({ sessionId: entry.id, archivedAt: undefined })
      setFailure(`Could not ${archived ? 'archive' : 'unarchive'} ${entry.title}.`)
      return false
    }
    return true
  }

  const handleArchive: THandleArchive = async ({ entry, archived }) => {
    if (!archived) setUndo((current) => undoAfterRestoreOf({ undo: current, sessionId: entry.id }))
    if (!(await persist({ entry, archived }))) return
    if (archived) {
      const outcome = archiveOutcomeOf({ archivedId: entry.id, selectedId, pathname })
      if (outcome.deselect) selectedSessionStore().select(null)
      applyNavigation(outcome.navigation)
      setUndo(archiveUndoOf({ entry, reopens: outcome.deselect, now: Date.now() }))
    }
    await reload()
  }

  const handleUndo = () => {
    if (undo === null) return
    setUndo(null)
    void (async () => {
      if (!(await persist({ entry: undo.entry, archived: false }))) return
      if (undo.reopens) onReopen(undo.entry)
      await reload()
    })()
  }

  return { handleArchive, handleUndo, failure, undo }
}
