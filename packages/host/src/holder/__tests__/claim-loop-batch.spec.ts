import { describe, expect, it } from 'bun:test'

import type { Lease } from '@dltech/atlas-core'
import { LogPort, type LogEntry } from '@dltech/atlas-observability'

import { ClaimLoop, type ClaimBatch } from '../claim-loop'
import { FakeClock } from './rig-fakes'

const leaseOf = (sessionId: string): Lease => ({
  sessionId,
  epoch: 1,
  holderHostId: 1,
  wantsHolder: false,
  attempts: 0,
  retryAfter: null,
})

const settleLoop = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await new Promise((resolve) => setTimeout(resolve, 0))
}

class MessageLog extends LogPort {
  readonly messages: string[] = []

  record(entry: LogEntry): void {
    this.messages.push(entry.message)
  }
}

type Gate = { open(): void; opened: Promise<void> }

const gateOf = (): Gate => {
  let open = (): void => undefined
  const opened = new Promise<void>((resolve) => {
    open = resolve
  })
  return { open, opened }
}

const rigOf = (args: {
  batches: ClaimBatch[]
  hold?: (sessionId: string) => Promise<void>
  onTick?: () => Promise<void>
  tickMs?: number
  log?: MessageLog
}) => {
  const started: string[] = []
  const queue = [...args.batches]
  let claims = 0
  const clock = new FakeClock()
  const loop = new ClaimLoop({
    timers: clock,
    tickMs: args.tickMs ?? 0,
    hostId: () => 1,
    draining: () => false,
    claimNext: async () => {
      claims += 1
      return queue.shift() ?? { leases: [], nextRetryAt: null }
    },
    hold: async ({ lease }) => {
      started.push(lease.sessionId)
      await args.hold?.(lease.sessionId)
    },
    onTick: args.onTick ?? (async () => undefined),
    settlePending: async () => undefined,
    log: args.log,
  })
  return { loop, clock, started, claims: () => claims }
}

describe('ClaimLoop batch holds', () => {
  it('starts every hold of a batch before any of them finishes', async () => {
    const gate = gateOf()
    const ids = ['a', 'b', 'c', 'd', 'e']
    const rig = rigOf({
      batches: [{ leases: ids.map(leaseOf), nextRetryAt: null }],
      hold: () => gate.opened,
    })
    rig.loop.start()
    await settleLoop()
    expect(rig.started).toEqual(ids)
    gate.open()
    rig.loop.stop()
  })

  it('claims again while the holds of the previous batch are still running', async () => {
    const gate = gateOf()
    const rig = rigOf({
      batches: [{ leases: [leaseOf('a')], nextRetryAt: null }],
      hold: () => gate.opened,
    })
    rig.loop.start()
    await settleLoop()
    const before = rig.claims()
    rig.loop.ring()
    await settleLoop()
    expect(rig.claims()).toBe(before + 1)
    gate.open()
    rig.loop.stop()
  })

  it('keeps holding the other leases when one hold fails and logs it', async () => {
    const log = new MessageLog()
    const rig = rigOf({
      batches: [{ leases: ['a', 'b', 'c'].map(leaseOf), nextRetryAt: null }],
      hold: async (sessionId) => {
        if (sessionId === 'b') throw new Error('boom')
      },
      log,
    })
    rig.loop.start()
    await settleLoop()
    expect(rig.started).toEqual(['a', 'b', 'c'])
    expect(log.messages).toEqual(['holding b failed'])
    rig.loop.stop()
  })

  it('runs the lease audit only after the in-flight holds have finished', async () => {
    const gate = gateOf()
    const ticks: string[] = []
    const rig = rigOf({
      batches: [
        { leases: [leaseOf('a')], nextRetryAt: null },
        { leases: [], nextRetryAt: null },
      ],
      hold: () => gate.opened,
      tickMs: 20_000,
      onTick: async () => {
        ticks.push('audit')
      },
    })
    rig.loop.start()
    await settleLoop()
    rig.clock.advance(25_000)
    await settleLoop()
    expect(ticks).toEqual([])
    gate.open()
    await settleLoop()
    expect(ticks).toEqual(['audit'])
    rig.loop.stop()
  })
})
