import { ServiceUnavailableException } from '@nestjs/common'
import type { ControlSessionRow } from '@dltech/atlas-control'
import { ECallStatus, TERMINAL_SOCKET_PORT } from '@dltech/atlas-protocol'
import {
  TERMINAL_TICKET_TTL_SECONDS,
  daemonToken,
  mintTerminalTicket,
} from '@dltech/atlas-protocol/engine'
import { sandboxNameOf } from '@dltech/atlas-pods/sandbox/sandbox-names'
import type { PreviewReconciler, PreviewTunnels } from '@dltech/atlas-previews'

import type { AgentHostEnv } from './config/env'
import type { PodOps } from './host/pod-ops'

export const TERMINAL_TICKETS = Symbol('AGENT_HOST_TERMINAL_TICKETS')

export type TerminalTicket = { url: string; ticket: string; expiresAt: number; sessionId: string }

export type TerminalTicketRequest = { row: ControlSessionRow; userId: string }

export type TerminalTickets = {
  issue(args: TerminalTicketRequest): Promise<TerminalTicket>
}

const TUNNEL_UNREACHABLE = 'the session pod did not answer about its tunnel — retry'

const ensureTunnel = async (args: {
  ops: PodOps | null
  sessionId: string
  tunnelToken: string
}): Promise<void> => {
  if (args.ops === null) throw new ServiceUnavailableException('pod access is not running')
  const outcome = await args.ops.invoke({
    sessionId: args.sessionId,
    op: { op: 'previews.ensure', tunnelToken: args.tunnelToken },
    waitForHolder: true,
  })
  if (outcome.state !== 'ok') throw new ServiceUnavailableException(TUNNEL_UNREACHABLE)
  const result = outcome.result
  if (result.status !== ECallStatus.Ok)
    throw new ServiceUnavailableException(
      `the tunnel of this pod did not come up: ${result.error.message}`,
    )
  if (result.op !== 'previews.ensure' || result.value.state === 'up') return
  throw new ServiceUnavailableException(`the tunnel of this pod is ${result.value.state}`)
}

export const terminalTicketsOf = (args: {
  env: AgentHostEnv
  previews: PreviewTunnels
  reconciler: PreviewReconciler
  ops: PodOps | null
  nowMs?: (() => number) | undefined
}): TerminalTickets => ({
  issue: async ({ row, userId }) => {
    const podSessionId = row.podSessionId ?? row.sessionId
    const exposed = await args.previews.expose({
      podSessionId,
      threadId: row.mainThreadId,
      userId,
      port: TERMINAL_SOCKET_PORT,
    })
    const reconciled = await args.reconciler.run({ podSessionId })
    if (reconciled.kind === 'failed')
      throw new ServiceUnavailableException(
        `the tunnel of this pod did not sync: ${reconciled.reason}`,
      )
    await ensureTunnel({
      ops: args.ops,
      sessionId: row.sessionId,
      tunnelToken: exposed.tunnelToken,
    })
    const minted = mintTerminalTicket({
      daemonToken: daemonToken({
        secret: args.env.daemonSecret,
        sandboxName: sandboxNameOf(podSessionId),
      }),
      sessionId: podSessionId,
      userId,
      ttlSeconds: TERMINAL_TICKET_TTL_SECONDS,
      nowMs: (args.nowMs ?? Date.now)(),
    })
    return {
      url: exposed.url.replace(/^https/, 'wss'),
      ticket: minted.ticket,
      expiresAt: minted.expiresAt,
      sessionId: podSessionId,
    }
  },
})
