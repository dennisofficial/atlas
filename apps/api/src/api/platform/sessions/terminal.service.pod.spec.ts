import { describe, expect, it, vi } from 'bun:test'
import { NotFoundException } from '@nestjs/common'
import { ECallFailure, ECallStatus, type CallResult } from '@dltech/atlas-protocol'
import { PodNotReadyError } from './pod-errors'
import { opsOf, parked, planeOf, serviceOf } from './terminal.service.fixture'

const failedOf = (op: 'terminal.read' | 'terminal.write', message: string): CallResult =>
  ({
    status: ECallStatus.Failed,
    op,
    error: { code: ECallFailure.NotFound, message },
  }) as CallResult

describe('TerminalService pod calls', () => {
  it('write and resize surface the unheld session and keep the row', async () => {
    const plane = planeOf()
    const ops = opsOf(() => parked)
    const service = serviceOf(plane, ops)
    await expect(
      service.write({ userId: 'u1', sessionId: 's1', terminalId: 't1', data: 'x' }),
    ).rejects.toBeInstanceOf(PodNotReadyError)
    await expect(
      service.resize({ userId: 'u1', sessionId: 's1', terminalId: 't1', cols: 10, rows: 5 }),
    ).rejects.toBeInstanceOf(PodNotReadyError)
    expect(ops.invoke.mock.calls.map((call) => call[0].op.op)).toEqual([
      'terminal.write',
      'terminal.resize',
    ])
    expect(ops.invoke.mock.calls.map((call) => call[0].waitForHolder)).toEqual([true, true])
    expect(plane.deleteTerminal).not.toHaveBeenCalled()
  })

  it('close deletes the row even when the pod is parked', async () => {
    const plane = planeOf()
    const ops = opsOf(() => parked)
    const out = await serviceOf(plane, ops).close({
      userId: 'u1',
      sessionId: 's1',
      terminalId: 't1',
    })
    expect(out).toEqual({ state: 'done' })
    expect(ops.invoke).toHaveBeenCalledWith({
      sessionId: 's1',
      op: { op: 'terminal.close', terminalId: 't1' },
      waitForHolder: true,
    })
    expect(plane.deleteTerminal).toHaveBeenCalledWith({ sessionId: 's1', terminalId: 't1' })
  })

  it('a parked read throws PodNotReadyError', async () => {
    const plane = planeOf()
    const ops = opsOf(() => parked)
    await expect(
      serviceOf(plane, ops).read({ userId: 'u1', sessionId: 's1', terminalId: 't1', offset: 0 }),
    ).rejects.toBeInstanceOf(PodNotReadyError)
  })

  it('read repairs a terminal the pod no longer has', async () => {
    const plane = planeOf()
    const ops = opsOf(() => ({
      state: 'ok',
      result: failedOf('terminal.read', 'no terminal t1'),
    }))
    const out = await serviceOf(plane, ops).read({
      userId: 'u1',
      sessionId: 's1',
      terminalId: 't1',
      offset: 12,
    })
    expect(plane.endTerminal).toHaveBeenCalledWith({
      sessionId: 's1',
      terminalId: 't1',
      reason: 'pod-slept',
    })
    expect(out).toEqual({
      offset: 0,
      data: '',
      totalBytes: 0,
      exited: { exitCode: null, signal: null },
    })
  })

  it('write ends a terminal the pod no longer has instead of leaving the row open', async () => {
    const plane = planeOf()
    const ops = opsOf(() => ({
      state: 'ok',
      result: failedOf('terminal.write', 'no terminal t1'),
    }))
    await expect(
      serviceOf(plane, ops).write({ userId: 'u1', sessionId: 's1', terminalId: 't1', data: 'x' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST', message: 'no terminal t1' })
    expect(plane.endTerminal).toHaveBeenCalledWith({
      sessionId: 's1',
      terminalId: 't1',
      reason: 'pod-slept',
    })
  })

  it('write keeps the row when the pod refuses for another reason', async () => {
    const plane = planeOf()
    const ops = opsOf(() => ({
      state: 'ok',
      result: {
        status: ECallStatus.Failed,
        op: 'terminal.write',
        error: { code: ECallFailure.InvalidInput, message: 'terminal t1 is closed' },
      } as CallResult,
    }))
    await expect(
      serviceOf(plane, ops).write({ userId: 'u1', sessionId: 's1', terminalId: 't1', data: 'x' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST', message: 'terminal t1 is closed' })
    expect(plane.endTerminal).not.toHaveBeenCalled()
  })

  it('read replays the pod answer for a live terminal', async () => {
    const plane = planeOf()
    const value = { offset: 4, data: 'aGk=', totalBytes: 6, exited: null }
    const ops = opsOf(() => ({
      state: 'ok',
      result: { status: ECallStatus.Ok, op: 'terminal.read', value } as CallResult,
    }))
    const out = await serviceOf(plane, ops).read({
      userId: 'u1',
      sessionId: 's1',
      terminalId: 't1',
      offset: 4,
    })
    expect(out).toEqual(value)
    expect(plane.endTerminal).not.toHaveBeenCalled()
  })

  it('records an exit the socket lane reports, without touching the pod', async () => {
    const plane = planeOf()
    const ops = opsOf(() => parked)
    const out = await serviceOf(plane, ops).exited({
      userId: 'u1',
      sessionId: 's1',
      terminalId: 't1',
      exitCode: 3,
      signal: null,
    })
    expect(out).toEqual({ state: 'done' })
    expect(plane.endTerminal).toHaveBeenCalledWith({
      sessionId: 's1',
      terminalId: 't1',
      reason: 'exited',
      exitCode: 3,
      signal: null,
    })
    expect(ops.invoke).not.toHaveBeenCalled()
  })

  it('refuses an exit for a session the caller does not own', async () => {
    const plane = planeOf()
    const ops = opsOf(() => parked)
    await expect(
      serviceOf(plane, ops, {
        sessions: {
          requireOwnedSession: vi.fn(async () =>
            Promise.reject(new NotFoundException('session not found')),
          ),
        },
      }).exited({
        userId: 'u2',
        sessionId: 's1',
        terminalId: 't1',
        exitCode: 0,
        signal: null,
      }),
    ).rejects.toBeInstanceOf(NotFoundException)
    expect(plane.endTerminal).not.toHaveBeenCalled()
  })

  it('leaves asking for a holder to the pod ops', async () => {
    const plane = planeOf()
    const ops = opsOf(() => parked)
    const service = serviceOf(plane, ops)
    await service.list({ userId: 'u1', sessionId: 's1' })
    await service.open({ userId: 'u1', sessionId: 's1', cols: 80, rows: 24 }).catch(() => undefined)
    await service.rename({ userId: 'u1', sessionId: 's1', terminalId: 't1', name: 'x' })
    await service
      .write({ userId: 'u1', sessionId: 's1', terminalId: 't1', data: 'x' })
      .catch(() => undefined)
    await service
      .resize({ userId: 'u1', sessionId: 's1', terminalId: 't1', cols: 10, rows: 5 })
      .catch(() => undefined)
    await service.close({ userId: 'u1', sessionId: 's1', terminalId: 't1' })
    await service
      .read({ userId: 'u1', sessionId: 's1', terminalId: 't1', offset: 0 })
      .catch(() => undefined)
    expect(plane.revoke).not.toHaveBeenCalled()
  })
})
