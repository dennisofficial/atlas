import { afterAll, describe, expect, it } from 'bun:test'

import type { CommandOutputFrame } from '@dltech/atlas-protocol'

import { until } from '../../stream/__tests__/until'
import {
  commandOutputRelayOf,
  createCommandOutputBus,
  type CommandOutputBus,
} from '../command-output-bus'

const url = process.env.ATLAS_TEST_REDIS_URL ?? 'redis://127.0.0.1:55442'

describe.skipIf(process.env.ATLAS_TEST_REDIS_URL === undefined)('redis command output bus', () => {
  const buses: CommandOutputBus[] = []

  afterAll(async () => {
    for (const bus of buses.splice(0)) await bus.close()
  })

  const busOf = (): CommandOutputBus => {
    const bus = createCommandOutputBus({ url })
    buses.push(bus)
    return bus
  }

  it('carries the tail of a running command from the host to another instance', async () => {
    const host = busOf()
    const viewer = busOf()
    const relay = commandOutputRelayOf(host)
    const call = { sessionId: `ses-${crypto.randomUUID()}`, callId: 'cal-1' }
    const tail = relay.open({ ...call, epoch: 1 })
    tail.push('before\n')
    const frames: CommandOutputFrame[] = []
    const unsubscribe = await viewer.subscribe({ call, listener: (frame) => frames.push(frame) })
    await viewer.requestWatch({ ...call, watcherId: 'w-1', ttlMs: 15_000 })
    await until(() => frames.length === 1, 'the tail printed before the watch')
    tail.push('after\n')
    await until(() => frames.length === 2, 'the output printed after the watch')
    expect(frames.map((frame) => frame.text).join('')).toBe('before\nafter\n')
    await unsubscribe()
  })
})
