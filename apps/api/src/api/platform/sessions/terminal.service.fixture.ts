import { vi } from 'bun:test'
import type { ControlPlane, ControlSessionRow, ControlTerminalRow } from '@dltech/atlas-control'
import type { PodCallOutcome } from '@dltech/atlas-host'
import { ELiveOpFailure, type CallOp, type CallResult } from '@dltech/atlas-protocol'
import type { PodOps, TerminalTickets } from '../../../agent'
import { TerminalService } from './terminal.service'
import type { SessionsService } from './sessions.service'

export const rowOf = (over: Partial<ControlTerminalRow> = {}): ControlTerminalRow => ({
  sessionId: 's1',
  terminalId: 't1',
  ordinal: 1,
  name: 'Terminal 1',
  state: 'open',
  exitCode: null,
  signal: null,
  endedReason: null,
  createdAt: '2026-11-19T00:00:00.000Z',
  endedAt: null,
  ...over,
})

export const planeOf = () => ({
  listTerminals: vi.fn(async () => [rowOf()]),
  readTerminal: vi.fn(async () => rowOf()),
  createTerminal: vi.fn(async (_args: { sessionId: string; terminalId: string; limit: number }) =>
    rowOf({ state: 'opening' }),
  ),
  renameTerminal: vi.fn(async () => rowOf()),
  markTerminalOpen: vi.fn(async () => undefined),
  endTerminal: vi.fn(async () => rowOf({ state: 'ended', endedReason: 'pod-slept' })),
  endTerminals: vi.fn(async () => 1),
  deleteTerminal: vi.fn(async () => undefined),
  revoke: vi.fn(),
})

export const okOf = (result: CallResult) => ({ state: 'ok' as const, result })

export const parked: PodCallOutcome = {
  state: 'unavailable',
  reason: ELiveOpFailure.Asleep,
}

export const opsOf = (answer: (op: CallOp) => PodCallOutcome) => ({
  invoke: vi.fn(
    async (args: { op: CallOp; waitForHolder?: boolean | undefined }): Promise<PodCallOutcome> =>
      answer(args.op),
  ),
})

export const owned = () => ({ requireOwnedSession: vi.fn(async () => undefined) })

export const serviceOf = (
  plane: ReturnType<typeof planeOf>,
  ops: ReturnType<typeof opsOf>,
  extra: { sessions?: unknown; tickets?: unknown } = {},
) =>
  new TerminalService(
    plane as unknown as ControlPlane,
    (extra.sessions ?? owned()) as unknown as SessionsService,
    ops as unknown as PodOps,
    (extra.tickets ?? null) as TerminalTickets | null,
  )

export const sessionRowOf = (over: Partial<ControlSessionRow> = {}): ControlSessionRow =>
  ({
    sessionId: 's1',
    userId: 'u1',
    mainThreadId: 'th1',
    podSessionId: 'pod-1',
    archivedAt: null,
    deletedAt: null,
    ...over,
  }) as unknown as ControlSessionRow

export const ticketsOf = (
  issue: (args: { row: ControlSessionRow; userId: string }) => Promise<unknown>,
) => ({ issue: vi.fn(issue) }) as unknown as TerminalTickets & { issue: ReturnType<typeof vi.fn> }
