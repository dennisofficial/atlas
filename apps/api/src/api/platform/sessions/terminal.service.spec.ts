import { describe, expect, it, vi } from 'bun:test'
import { NotFoundException, ServiceUnavailableException } from '@nestjs/common'
import { ECallStatus, MAX_TERMINALS, type CallResult } from '@dltech/atlas-protocol'
import { PodNotReadyError } from './pod-errors'
import {
  okOf,
  opsOf,
  parked,
  planeOf,
  serviceOf,
  sessionRowOf,
  ticketsOf,
} from './terminal.service.fixture'

describe('TerminalService', () => {
  it('lists rows without touching the pod', async () => {
    const plane = planeOf()
    const ops = opsOf(() => okOf({ status: ECallStatus.Ok, op: 'terminal.write', value: null }))
    const out = await serviceOf(plane, ops).list({ userId: 'u1', sessionId: 's1' })
    expect(out.terminals[0]?.terminalId).toBe('t1')
    expect(out.terminals[0]?.createdAt).toBe(Date.parse('2026-11-19T00:00:00.000Z'))
    expect(ops.invoke).not.toHaveBeenCalled()
  })

  it('opening mints the id, claims the next ordinal row and marks it open', async () => {
    const plane = planeOf()
    const ops = opsOf(() => ({
      state: 'ok',
      result: {
        status: ECallStatus.Ok,
        op: 'terminal.open',
        value: { terminalId: 'minted', pid: 42 },
      } as CallResult,
    }))
    const out = await serviceOf(plane, ops).open({
      userId: 'u1',
      sessionId: 's1',
      cols: 80,
      rows: 24,
    })
    const minted = plane.createTerminal.mock.calls[0]?.[0]
    expect(plane.createTerminal).toHaveBeenCalledWith({
      sessionId: 's1',
      terminalId: minted?.terminalId ?? '',
      limit: MAX_TERMINALS,
    })
    expect(ops.invoke).toHaveBeenCalledWith({
      sessionId: 's1',
      op: {
        op: 'terminal.open',
        terminalId: minted?.terminalId ?? '',
        cols: 80,
        rows: 24,
      },
      waitForHolder: true,
    })
    expect(plane.markTerminalOpen).toHaveBeenCalledWith({
      sessionId: 's1',
      terminalId: minted?.terminalId ?? '',
    })
    expect(out).toEqual({ state: 'open', terminalId: 'minted', pid: 42 })
  })

  it('refuses to open past the cap', async () => {
    const plane = planeOf()
    plane.createTerminal.mockResolvedValueOnce(undefined as never)
    const ops = opsOf(() => parked)
    await expect(
      serviceOf(plane, ops).open({ userId: 'u1', sessionId: 's1', cols: 80, rows: 24 }),
    ).rejects.toThrow(`${MAX_TERMINALS} terminals`)
    expect(ops.invoke).not.toHaveBeenCalled()
  })

  it('deletes the row and surfaces the unheld session when no holder arrives', async () => {
    const plane = planeOf()
    const ops = opsOf(() => parked)
    await expect(
      serviceOf(plane, ops).open({ userId: 'u1', sessionId: 's1', cols: 80, rows: 24 }),
    ).rejects.toBeInstanceOf(PodNotReadyError)
    expect(plane.deleteTerminal).toHaveBeenCalledTimes(1)
    expect(plane.markTerminalOpen).not.toHaveBeenCalled()
  })

  it('rename stays in the control plane', async () => {
    const plane = planeOf()
    const ops = opsOf(() => parked)
    const out = await serviceOf(plane, ops).rename({
      userId: 'u1',
      sessionId: 's1',
      terminalId: 't1',
      name: 'build',
    })
    expect(out).toEqual({ state: 'done' })
    expect(plane.renameTerminal).toHaveBeenCalledWith({
      sessionId: 's1',
      terminalId: 't1',
      name: 'build',
    })
    expect(ops.invoke).not.toHaveBeenCalled()
  })

  it('mints a socket ticket for the callers pod session', async () => {
    const plane = planeOf()
    const ops = opsOf(() => parked)
    const row = sessionRowOf()
    const tickets = ticketsOf(async () => ({
      url: 'wss://47301-label.byatlas.dev',
      ticket: 'tt1.payload.signature',
      expiresAt: 1_800_000_000_000,
      sessionId: 'pod-1',
    }))
    const out = await serviceOf(plane, ops, {
      sessions: { requireOwnedSession: vi.fn(async () => row) },
      tickets,
    }).ticket({ userId: 'u1', sessionId: 's1' })
    expect(tickets.issue).toHaveBeenCalledWith({ row, userId: 'u1' })
    expect(out).toEqual({
      url: 'wss://47301-label.byatlas.dev',
      ticket: 'tt1.payload.signature',
      expiresAt: 1_800_000_000_000,
      sessionId: 'pod-1',
    })
  })

  it('refuses a session the caller does not own without touching the pod', async () => {
    const plane = planeOf()
    const ops = opsOf(() => parked)
    const tickets = ticketsOf(async () => ({}) as never)
    await expect(
      serviceOf(plane, ops, {
        sessions: {
          requireOwnedSession: vi.fn(async () =>
            Promise.reject(new NotFoundException('session not found')),
          ),
        },
        tickets,
      }).ticket({ userId: 'u2', sessionId: 's1' }),
    ).rejects.toBeInstanceOf(NotFoundException)
    expect(tickets.issue).not.toHaveBeenCalled()
  })

  it('surfaces a tunnel failure as a retryable service error', async () => {
    const plane = planeOf()
    const ops = opsOf(() => parked)
    const tickets = ticketsOf(async () => {
      throw new ServiceUnavailableException('the tunnel of this pod is failed')
    })
    await expect(
      serviceOf(plane, ops, {
        sessions: { requireOwnedSession: vi.fn(async () => sessionRowOf()) },
        tickets,
      }).ticket({ userId: 'u1', sessionId: 's1' }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException)
  })

  it('reports missing pod access instead of minting a ticket', async () => {
    const plane = planeOf()
    const ops = opsOf(() => parked)
    await expect(
      serviceOf(plane, ops, {
        sessions: { requireOwnedSession: vi.fn(async () => sessionRowOf()) },
      }).ticket({ userId: 'u1', sessionId: 's1' }),
    ).rejects.toMatchObject({ status: 503 })
  })
})
