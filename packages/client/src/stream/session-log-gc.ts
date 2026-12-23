import type { SessionLog } from './session-log'
import { sessionOfLogKey } from './thread-log-key'

export type SessionArchiveState = { sessionId: string; archived: boolean }

export type ArchiveMarkers = Readonly<Record<string, number>>

export const ARCHIVE_MARKERS_KEY = 'archive-markers'

export const ARCHIVE_GC_GRACE_MS = 24 * 60 * 60 * 1000

export const sessionLogDeletionsOf = (args: {
  cached: readonly string[]
  sessions: readonly SessionArchiveState[]
}): readonly string[] => {
  const archived = new Set(
    args.sessions.filter((session) => session.archived).map((session) => session.sessionId),
  )
  return args.cached.filter((key) => archived.has(sessionOfLogKey(key)))
}

export type ArchiveGcPlan = {
  deletions: readonly string[]
  markers: ArchiveMarkers
}

export const archiveMarkersOf = (value: unknown): ArchiveMarkers => {
  if (typeof value !== 'object' || value === null) return {}
  const markers: Record<string, number> = {}
  for (const [sessionId, at] of Object.entries(value)) {
    if (typeof at === 'number' && Number.isFinite(at)) markers[sessionId] = at
  }
  return markers
}

export const withoutArchiveMarker = ({
  markers,
  sessionId,
}: {
  markers: ArchiveMarkers
  sessionId: string
}): ArchiveMarkers => {
  if (markers[sessionId] === undefined) return markers
  const remaining = { ...markers }
  delete remaining[sessionId]
  return remaining
}

export const planArchiveGc = (args: {
  cached: readonly string[]
  sessions: readonly SessionArchiveState[]
  markers: ArchiveMarkers
  now: number
}): ArchiveGcPlan => {
  const stateBySession = new Map(args.sessions.map((s) => [s.sessionId, s.archived]))
  const markers: Record<string, number> = {}
  const deletions: string[] = []
  for (const key of args.cached) {
    const seen = args.markers[key]
    const state = stateBySession.get(sessionOfLogKey(key))
    if (state === false) continue
    if (state === undefined && seen === undefined) continue
    const archivedAt = seen ?? args.now
    if (args.now - archivedAt >= ARCHIVE_GC_GRACE_MS) {
      deletions.push(key)
      continue
    }
    markers[key] = archivedAt
  }
  const unchanged = JSON.stringify(markers) === JSON.stringify(args.markers)
  return { deletions, markers: unchanged ? args.markers : markers }
}

export const gcSessionLog = async (args: {
  log: SessionLog
  sessions: readonly SessionArchiveState[]
  now?: number
}): Promise<void> => {
  if (args.log.collectArchived !== undefined) {
    await args.log
      .collectArchived({ sessions: args.sessions, now: args.now ?? Date.now() })
      .catch(() => undefined)
    return
  }
  const cached = await args.log.listSessions().catch(() => [] as readonly string[])
  const stale = sessionLogDeletionsOf({ cached, sessions: args.sessions })
  await Promise.all(
    stale.map((sessionId) => args.log.deleteSession(sessionId).catch(() => undefined)),
  )
}
