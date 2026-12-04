import { describe, expect, it } from 'bun:test'

import type { ControlSessionRow } from '@dltech/atlas-control'
import { agent37DaemonToken } from '@dltech/atlas-pods/sandbox/agent37/agent37-instances'
import { sandboxNameOf } from '@dltech/atlas-pods/sandbox/sandbox-names'
import { ECallStatus } from '@dltech/atlas-protocol'
import { daemonToken, terminalTicketValid } from '@dltech/atlas-protocol/engine'
import type { PreviewReconciler, PreviewTunnels } from '@dltech/atlas-previews'

import type { AgentHostEnv } from '../config/env'
import type { PodOps } from '../host/pod-ops'
import { terminalTicketsOf } from '../terminal-tickets'

const POD_SESSION_ID = 'pod-1'
const SECRET = 'test-daemon-secret'

const env: AgentHostEnv = {
  databaseUrl: 'postgresql://atlas:atlas@localhost:5433/atlas',
  databaseDirectUrl: 'postgresql://atlas:atlas@localhost:5433/atlas',
  redisUrl: 'redis://localhost:6379',
  daemonSecret: SECRET,
  secretsEncryptionKey: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2',
  apiOrigin: 'http://localhost:3400',
  cloudflare: { apiToken: 'cf-token', accountId: 'cf-account', zoneId: 'cf-zone' },
  previewDomain: 'byatlas.dev',
  agent37: null,
  mediaBlobToken: null,
  githubApp: { appId: undefined, appPrivateKey: undefined },
  daemonBundlePath: 'daemon.js',
  port: 3400,
  publicUrl: 'https://api.byatlas.io',
  trustedOrigins: [],
  jinaApiKey: undefined,
  contextDevApiKey: undefined,
}

const row = {
  sessionId: 'ses-1',
  podSessionId: POD_SESSION_ID,
  mainThreadId: 'thr-1',
} as unknown as ControlSessionRow

const previews = {
  expose: async () => ({
    url: 'https://47300-label00001.byatlas.dev',
    tunnelToken: 'tunnel-token',
  }),
} as unknown as PreviewTunnels

const reconciler = {
  run: async () => ({ kind: 'synced' }),
} as unknown as PreviewReconciler

const ops = {
  invoke: async () => ({
    state: 'ok',
    result: {
      status: ECallStatus.Ok,
      op: 'previews.ensure',
      value: { state: 'up', restarts: 0, tail: '' },
    },
  }),
} as unknown as PodOps

const issue = async () =>
  await terminalTicketsOf({ env, previews, reconciler, ops }).issue({
    row,
    userId: 'usr-1',
  })

describe('terminal tickets', () => {
  it('mints a ticket the agent37 provider token verifies', async () => {
    const ticket = await issue()

    expect(
      terminalTicketValid({
        daemonToken: agent37DaemonToken({ secret: SECRET, podSessionId: POD_SESSION_ID }),
        ticket: ticket.ticket,
        nowMs: Date.now(),
      }),
    ).toEqual({ sessionId: POD_SESSION_ID, userId: 'usr-1' })
    expect(ticket.url).toBe('wss://47300-label00001.byatlas.dev')
    expect(ticket.sessionId).toBe(POD_SESSION_ID)
  })

  it('refuses a ticket signed with the retired sandbox-name token', async () => {
    const ticket = await issue()

    expect(
      terminalTicketValid({
        daemonToken: daemonToken({ secret: SECRET, sandboxName: sandboxNameOf(POD_SESSION_ID) }),
        ticket: ticket.ticket,
        nowMs: Date.now(),
      }),
    ).toBeNull()
  })
})
