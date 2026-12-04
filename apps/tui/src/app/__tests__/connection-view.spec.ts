import { describe, expect, test } from 'bun:test'

import { ESandboxStatus, type SessionStatusOutput } from '@dltech/atlas-protocol'
import { ESessionConnection } from '@dltech/atlas-client/stream'
import { podPowerOf, SANDBOX_WAKE_REASON } from '@dltech/atlas-core'

import { connectionViewOf } from '../connection-view'

const AT = '2026-11-20T00:00:00.000Z'

const statusOf = (sandbox: ESandboxStatus | null): SessionStatusOutput =>
  ({
    state: 'idle',
    lease: { epoch: 1, holderHostId: null, live: false },
    ...(sandbox === null
      ? {}
      : {
          sandbox: { status: sandbox, at: AT },
          pod: {
            phase: 'steady',
            power: podPowerOf({
              sandboxStatus: sandbox,
              sandboxStatusAt: AT,
              sandboxStatusReason: null,
              parkError: null,
            }),
          },
        }),
  }) as unknown as SessionStatusOutput

describe('connectionViewOf', () => {
  test('live and catching-up are both connected; catching-up is stale', () => {
    expect(connectionViewOf({ connection: ESessionConnection.Live, status: undefined })).toEqual({
      cloudConnected: true,
      reconnecting: false,
      disconnected: false,
      waking: false,
      waitingForSandbox: false,
      stale: false,
      sandboxSince: null,
    })
    expect(
      connectionViewOf({ connection: ESessionConnection.CatchingUp, status: undefined }),
    ).toEqual({
      cloudConnected: true,
      reconnecting: false,
      disconnected: false,
      waking: false,
      waitingForSandbox: false,
      stale: true,
      sandboxSince: null,
    })
  })

  test('reconnecting and offline each name their own state', () => {
    const reconnecting = connectionViewOf({
      connection: ESessionConnection.Reconnecting,
      status: undefined,
    })
    expect(reconnecting.cloudConnected).toBe(false)
    expect(reconnecting.reconnecting).toBe(true)
    expect(reconnecting.disconnected).toBe(false)

    const offline = connectionViewOf({ connection: ESessionConnection.Offline, status: undefined })
    expect(offline.disconnected).toBe(true)
    expect(offline.reconnecting).toBe(false)
  })

  test('a sleeping or waking sandbox is waking', () => {
    expect(
      connectionViewOf({
        connection: ESessionConnection.Reconnecting,
        status: statusOf(ESandboxStatus.Sleeping),
      }).waking,
    ).toBe(true)
    expect(
      connectionViewOf({
        connection: ESessionConnection.Reconnecting,
        status: statusOf(ESandboxStatus.Waking),
      }).waking,
    ).toBe(true)
  })

  test('a tool call waiting on a starting sandbox is waiting for the sandbox', () => {
    const status = { ...statusOf(ESandboxStatus.Waking), state: 'waiting-for-sandbox' }
    expect(
      connectionViewOf({
        connection: ESessionConnection.Live,
        status: status as unknown as SessionStatusOutput,
      }).waitingForSandbox,
    ).toBe(true)
    expect(
      connectionViewOf({
        connection: ESessionConnection.Live,
        status: statusOf(ESandboxStatus.Waking),
      }).waitingForSandbox,
    ).toBe(false)
  })

  test('a turn waiting on a sandbox wake leaves the wake to its transcript block', () => {
    const status = {
      ...statusOf(ESandboxStatus.Waking),
      state: 'waiting-for-sandbox',
      reason: SANDBOX_WAKE_REASON,
    }
    const view = connectionViewOf({
      connection: ESessionConnection.Live,
      status: status as unknown as SessionStatusOutput,
    })
    expect(view.waitingForSandbox).toBe(false)
    expect(view.sandboxSince).toBeNull()
  })

  test('hands the instant the wait began to the working line', () => {
    const since = '2026-11-30T10:00:00.000Z'
    const status = {
      ...statusOf(ESandboxStatus.Waking),
      state: 'waiting-for-sandbox',
      since,
    }
    expect(
      connectionViewOf({
        connection: ESessionConnection.Live,
        status: status as unknown as SessionStatusOutput,
      }).sandboxSince,
    ).toBe(since)
    expect(
      connectionViewOf({
        connection: ESessionConnection.Live,
        status: statusOf(ESandboxStatus.Waking),
      }).sandboxSince,
    ).toBeNull()
  })

  test('a running sandbox and a session with no status are not waking', () => {
    expect(
      connectionViewOf({
        connection: ESessionConnection.Live,
        status: statusOf(ESandboxStatus.Running),
      }).waking,
    ).toBe(false)
    expect(
      connectionViewOf({ connection: ESessionConnection.Live, status: undefined }).waking,
    ).toBe(false)
  })
})
