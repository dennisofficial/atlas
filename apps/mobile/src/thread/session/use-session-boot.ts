import { sessionBootViewOf, type BootView } from '@dltech/atlas-client/session'
import { ESessionConnection, type SessionSnapshot } from '@dltech/atlas-client/stream'
import { useMemo } from 'react'

export const useSessionBoot = (snapshot: SessionSnapshot): BootView | null =>
  useMemo(
    () =>
      sessionBootViewOf({
        events: snapshot.foldable,
        status: snapshot.status,
        setupOutput: snapshot.setupOutput,
        catchingUp: snapshot.connection === ESessionConnection.CatchingUp,
      }),
    [snapshot.foldable, snapshot.status, snapshot.setupOutput, snapshot.connection],
  )
