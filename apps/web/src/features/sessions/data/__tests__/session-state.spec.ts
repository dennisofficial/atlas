import { describe, expect, it } from 'bun:test'

import {
  EPodPowerPhase,
  ESessionStatus,
  SANDBOX_WAKE_REASON,
  type PodPower,
} from '@dltech/atlas-core'
import { EStreamErrorCode } from '@dltech/atlas-protocol'
import { ESessionConnection, type SessionSnapshot } from '@dltech/atlas-client/stream'

import { EHeaderState } from '@/features/threads/data/header-model'

import {
  canReconnectOf,
  headerStateOfSession,
  isSessionWorking,
  sessionStateLineOf,
} from '../session-state'

const LEASE = { epoch: 1, holderHostId: 1, live: true }

const snapshotOf = (params: {
  state?: ESessionStatus | undefined
  reason?: string
  power?: PodPower
  connection?: ESessionConnection
  error?: EStreamErrorCode
}): Pick<SessionSnapshot, 'status' | 'connection' | 'error'> => ({
  status:
    params.state === undefined
      ? undefined
      : {
          state: params.state,
          lease: LEASE,
          ...(params.reason === undefined ? {} : { reason: params.reason }),
          ...(params.power === undefined
            ? {}
            : { pod: { phase: 'steady' as const, power: params.power } }),
        },
  connection: params.connection ?? ESessionConnection.Live,
  error: params.error,
})

describe('isSessionWorking', () => {
  it('is true while the agent is busy', () => {
    for (const state of [
      ESessionStatus.Preparing,
      ESessionStatus.Queued,
      ESessionStatus.Thinking,
      ESessionStatus.RunningTool,
      ESessionStatus.WaitingToRetry,
      ESessionStatus.Resuming,
    ]) {
      expect(isSessionWorking(snapshotOf({ state }).status)).toBe(true)
    }
  })

  it('is false when idle, failed, blocked or unknown', () => {
    for (const state of [
      ESessionStatus.Idle,
      ESessionStatus.Failed,
      ESessionStatus.SetupFailed,
      ESessionStatus.StartFailed,
      ESessionStatus.WaitingForCredentials,
      undefined,
    ]) {
      expect(isSessionWorking(snapshotOf({ state }).status)).toBe(false)
    }
  })
})

describe('sessionStateLineOf', () => {
  it('says nothing when live and healthy', () => {
    expect(sessionStateLineOf(snapshotOf({ state: ESessionStatus.Thinking }))).toBeNull()
  })

  it('names the connection while it is not live', () => {
    expect(sessionStateLineOf(snapshotOf({ connection: ESessionConnection.CatchingUp }))).toBe(
      'Catching up…',
    )
    expect(sessionStateLineOf(snapshotOf({ connection: ESessionConnection.Reconnecting }))).toBe(
      'Reconnecting…',
    )
    expect(sessionStateLineOf(snapshotOf({ connection: ESessionConnection.Offline }))).toBe(
      'Disconnected',
    )
  })

  it('offers a reconnect while the stream is down', () => {
    expect(canReconnectOf(snapshotOf({ connection: ESessionConnection.Reconnecting }))).toBe(true)
    expect(canReconnectOf(snapshotOf({ connection: ESessionConnection.Offline }))).toBe(true)
    expect(canReconnectOf(snapshotOf({ connection: ESessionConnection.CatchingUp }))).toBe(false)
    expect(canReconnectOf(snapshotOf({ connection: ESessionConnection.Live }))).toBe(false)
  })

  it('gives the setup failure with its reason', () => {
    expect(
      sessionStateLineOf(snapshotOf({ state: ESessionStatus.SetupFailed, reason: 'clone failed' })),
    ).toBe('Setup failed: clone failed')
    expect(sessionStateLineOf(snapshotOf({ state: ESessionStatus.SetupFailed }))).toBe(
      'Setup failed',
    )
  })

  it('asks for credentials', () => {
    expect(sessionStateLineOf(snapshotOf({ state: ESessionStatus.WaitingForCredentials }))).toBe(
      'Waiting for model credentials',
    )
  })

  it('leaves a sandbox wake to the transcript row', () => {
    expect(
      sessionStateLineOf(
        snapshotOf({
          state: ESessionStatus.WaitingForSandbox,
          reason: SANDBOX_WAKE_REASON,
        }),
      ),
    ).toBeNull()
    expect(
      sessionStateLineOf(
        snapshotOf({
          state: ESessionStatus.WaitingForSandbox,
          reason: SANDBOX_WAKE_REASON,
          connection: ESessionConnection.Reconnecting,
        }),
      ),
    ).toBe('Reconnecting…')
  })

  it('names a first sandbox start', () => {
    expect(sessionStateLineOf(snapshotOf({ state: ESessionStatus.WaitingForSandbox }))).toBe(
      'Waiting for the sandbox to start',
    )
  })

  it('says nothing for a queued message, whose place is the dock', () => {
    expect(sessionStateLineOf(snapshotOf({ state: ESessionStatus.Queued }))).toBeNull()
  })

  it('puts a session problem ahead of the connection', () => {
    expect(
      sessionStateLineOf(
        snapshotOf({
          state: ESessionStatus.SetupFailed,
          reason: 'x',
          connection: ESessionConnection.Reconnecting,
        }),
      ),
    ).toBe('Setup failed: x')
  })
})

describe('sessionStateLineOf with a stream error', () => {
  it('names each error code', () => {
    const lineOf = (error: EStreamErrorCode) => sessionStateLineOf(snapshotOf({ error }))
    expect(lineOf(EStreamErrorCode.NotFound)).toBe('Session not found')
    expect(lineOf(EStreamErrorCode.ForbiddenLimit)).toBe('Too many open sessions')
    expect(lineOf(EStreamErrorCode.Internal)).toBe('Stream error — reload')
    expect(lineOf(EStreamErrorCode.BadFrame)).toBe('Stream error — reload')
  })

  it('puts the error ahead of the connection but behind a session problem', () => {
    expect(
      sessionStateLineOf(
        snapshotOf({
          error: EStreamErrorCode.NotFound,
          connection: ESessionConnection.CatchingUp,
        }),
      ),
    ).toBe('Session not found')
    expect(
      sessionStateLineOf(
        snapshotOf({
          state: ESessionStatus.SetupFailed,
          reason: 'x',
          error: EStreamErrorCode.NotFound,
        }),
      ),
    ).toBe('Setup failed: x')
  })
})

describe('headerStateOfSession', () => {
  it('maps the status onto the header badge', () => {
    expect(headerStateOfSession(snapshotOf({ state: ESessionStatus.Thinking }).status)).toBe(
      EHeaderState.Running,
    )
    expect(headerStateOfSession(snapshotOf({ state: ESessionStatus.Failed }).status)).toBe(
      EHeaderState.Failed,
    )
    expect(headerStateOfSession(snapshotOf({ state: ESessionStatus.SetupFailed }).status)).toBe(
      EHeaderState.Failed,
    )
    expect(
      headerStateOfSession(snapshotOf({ state: ESessionStatus.WaitingForCredentials }).status),
    ).toBe(EHeaderState.NeedsYou)
    expect(headerStateOfSession(snapshotOf({ state: ESessionStatus.Queued }).status)).toBe(
      EHeaderState.Running,
    )
    expect(headerStateOfSession(snapshotOf({ state: ESessionStatus.Idle }).status)).toBe(
      EHeaderState.Idle,
    )
    expect(headerStateOfSession(undefined)).toBe(EHeaderState.Idle)
  })

  it('reads the pod phase when no turn is running', () => {
    const starting: PodPower = { phase: EPodPowerPhase.Starting }
    const failed: PodPower = { phase: EPodPowerPhase.Failed }
    const asleep: PodPower = { phase: EPodPowerPhase.Asleep }
    expect(
      headerStateOfSession(snapshotOf({ state: ESessionStatus.Idle, power: starting }).status),
    ).toBe(EHeaderState.PodStarting)
    expect(
      headerStateOfSession(snapshotOf({ state: ESessionStatus.Idle, power: failed }).status),
    ).toBe(EHeaderState.PodFailed)
    expect(
      headerStateOfSession(snapshotOf({ state: ESessionStatus.Thinking, power: failed }).status),
    ).toBe(EHeaderState.Running)
    expect(
      headerStateOfSession(snapshotOf({ state: ESessionStatus.Idle, power: asleep }).status),
    ).toBe(EHeaderState.Idle)
  })
})
