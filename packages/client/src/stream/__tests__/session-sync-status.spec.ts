import { describe, expect, it } from 'bun:test'

import { ESessionStatus } from '@dltech/atlas-core'
import { EStreamErrorCode } from '@dltech/atlas-protocol'

import { ESessionConnection, type SessionSnapshot } from '../session-follower'
import { CATCH_UP_STATUS_DELAY_MS, sessionSyncStatusOf } from '../session-sync-status'

const snapshotOf = (
  connection: ESessionConnection,
): Pick<SessionSnapshot, 'status' | 'connection' | 'error'> => ({
  status: undefined,
  error: undefined,
  connection,
})

describe('the catch-up status', () => {
  it('waits 400 ms before showing the line and spinner together', () => {
    const snapshot = snapshotOf(ESessionConnection.CatchingUp)
    expect(CATCH_UP_STATUS_DELAY_MS).toBe(400)
    expect(sessionSyncStatusOf({ snapshot, catchUpReady: false })).toEqual({
      line: null,
      catchingUp: false,
    })
    expect(sessionSyncStatusOf({ snapshot, catchUpReady: true })).toEqual({
      line: 'Catching up…',
      catchingUp: true,
    })
  })

  for (const [connection, line] of [
    [ESessionConnection.Reconnecting, 'Reconnecting…'],
    [ESessionConnection.Offline, 'Disconnected'],
    [ESessionConnection.Live, null],
  ] as const) {
    it(`shows ${connection} at once without a catch-up spinner`, () => {
      expect(
        sessionSyncStatusOf({ snapshot: snapshotOf(connection), catchUpReady: false }),
      ).toEqual({
        line,
        catchingUp: false,
      })
    })
  }

  it('shows errors at once without a catch-up spinner', () => {
    expect(
      sessionSyncStatusOf({
        snapshot: {
          ...snapshotOf(ESessionConnection.CatchingUp),
          error: EStreamErrorCode.NotFound,
        },
        catchUpReady: false,
      }),
    ).toEqual({ line: 'Session not found', catchingUp: false })
  })

  it('shows a session failure at once without a catch-up spinner', () => {
    expect(
      sessionSyncStatusOf({
        snapshot: {
          ...snapshotOf(ESessionConnection.CatchingUp),
          status: {
            state: ESessionStatus.SetupFailed,
            reason: 'setup exited 1',
            lease: { epoch: 1, holderHostId: 1, live: true },
          },
        },
        catchUpReady: false,
      }),
    ).toEqual({ line: 'Setup failed: setup exited 1', catchingUp: false })
  })
})
