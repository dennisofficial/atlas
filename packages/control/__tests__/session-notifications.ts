import { afterAll, beforeAll } from 'bun:test'
import pg from 'pg'

import { type TestDatabase } from '@dltech/atlas-db/testing'
import {
  PG_BACKLOG_CHANGED_CHANNEL,
  PG_CHANGE_CHANNEL,
  PG_ROUTINES_CHANGED_CHANNEL,
  PG_WAKE_CHANNEL,
  backlogChangedSchema,
  routinesChangedSchema,
  sessionChangeSchema,
  type BacklogChanged,
  type RoutinesChanged,
  type SessionChange,
} from '@dltech/atlas-protocol'

const MARKER_CHANNEL = 'atlas_test_marker'

export type HeardNotifications = {
  changes: SessionChange[]
  wakes: string[]
  backlogs: BacklogChanged[]
  routines: RoutinesChanged[]
}

export type SessionNotifications = {
  heard(): Promise<HeardNotifications>
  clear(): Promise<void>
}

export const useSessionNotifications = (testDb: () => TestDatabase): SessionNotifications => {
  const changes: SessionChange[] = []
  const wakes: string[] = []
  const backlogs: BacklogChanged[] = []
  const routines: RoutinesChanged[] = []
  const markers = new Map<string, () => void>()
  let listener: pg.Client | undefined
  let lastMarker = 0

  const handleNotification = ({ channel, payload = '' }: pg.Notification): void => {
    if (channel === MARKER_CHANNEL) return markers.get(payload)?.()
    if (channel === PG_WAKE_CHANNEL) {
      wakes.push(payload)
      return
    }
    if (channel === PG_ROUTINES_CHANGED_CHANNEL) {
      routines.push(routinesChangedSchema.parse(JSON.parse(payload)))
      return
    }
    if (channel === PG_BACKLOG_CHANGED_CHANNEL) {
      backlogs.push(backlogChangedSchema.parse(JSON.parse(payload)))
      return
    }
    changes.push(sessionChangeSchema.parse(JSON.parse(payload)))
  }

  // Postgres delivers notifications in commit order, so once the marker arrives, so has every
  // notification committed before it: https://www.postgresql.org/docs/17/sql-notify.html
  const everyCommittedNotification = async (): Promise<void> => {
    lastMarker += 1
    const marker = String(lastMarker)
    const arrived = new Promise<void>((resolve) => markers.set(marker, resolve))
    await testDb().pool.query('SELECT pg_notify($1, $2)', [MARKER_CHANNEL, marker])
    await arrived
    markers.delete(marker)
  }

  beforeAll(async () => {
    listener = new pg.Client(testDb().url)
    listener.on('notification', handleNotification)
    await listener.connect()
    await listener.query(
      `LISTEN ${PG_WAKE_CHANNEL}; LISTEN ${PG_CHANGE_CHANNEL}; LISTEN ${PG_BACKLOG_CHANGED_CHANNEL}; LISTEN ${PG_ROUTINES_CHANGED_CHANNEL}; LISTEN ${MARKER_CHANNEL}`,
    )
  })

  afterAll(async () => {
    await listener?.end()
  })

  return {
    async heard() {
      await everyCommittedNotification()
      return {
        changes: [...changes],
        wakes: [...wakes],
        backlogs: [...backlogs],
        routines: [...routines],
      }
    },
    async clear() {
      await everyCommittedNotification()
      changes.length = 0
      wakes.length = 0
      backlogs.length = 0
      routines.length = 0
    },
  }
}
