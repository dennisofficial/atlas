import { describe, expect, it, vi } from 'bun:test'
import { ServiceUnavailableException } from '@nestjs/common'
import type { CommandOutputFrame, CommandOutputWatch } from '@dltech/atlas-protocol'

import { commandOutputRelayOf, type CommandOutputBus } from '../../../agent'
import { DrainStateService } from '../health/drain-state.service'
import { CommandOutputService } from './command-output.service'
import type { SessionsService } from './sessions.service'

const CALL = { sessionId: 'ses-1', callId: 'cal-1' }

const fakeBusOf = () => {
  const watchers = new Set<(watch: CommandOutputWatch) => void>()
  const listeners = new Set<(frame: CommandOutputFrame) => void>()
  const requests: CommandOutputWatch[] = []
  const published: CommandOutputFrame[] = []
  const link = { down: false }
  const bus: CommandOutputBus = {
    onWatch: (listener) => {
      watchers.add(listener)
      return () => void watchers.delete(listener)
    },
    requestWatch: async (watch) => {
      requests.push(watch)
      for (const listener of watchers) listener(watch)
    },
    publish: async ({ frame }) => {
      published.push(frame)
      if (link.down) return
      for (const listener of listeners) listener(frame)
    },
    subscribe: async ({ listener }) => {
      listeners.add(listener)
      return async () => void listeners.delete(listener)
    },
    close: async () => undefined,
  }
  return { bus, requests, published, listeners, link }
}

const serviceOf = (args: {
  bus: CommandOutputBus | null
  owned?: boolean
  drain?: DrainStateService
}) => {
  const sessions = {
    requireOwnedSession: vi.fn(async () => {
      if (args.owned === false) throw new Error('not yours')
      return {}
    }),
  }
  return new CommandOutputService(
    sessions as unknown as SessionsService,
    args.drain ?? new DrainStateService(),
    args.bus,
    5,
  )
}

const readInto = async (args: {
  service: CommandOutputService
  frames: CommandOutputFrame[]
  signal: AbortSignal
}): Promise<void> => {
  const { service, frames, signal } = args
  for await (const frame of service.watch({ userId: 'u-1', ...CALL, signal })) frames.push(frame)
}

const until = async (check: () => boolean): Promise<void> => {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    if (check()) return
    await Bun.sleep(2)
  }
  throw new Error('timed out')
}

describe('CommandOutputService', () => {
  it('refuses a session the operator does not own before it asks for a watch', async () => {
    const { bus, requests } = fakeBusOf()
    const frames = serviceOf({ bus, owned: false }).watch({ userId: 'u-2', ...CALL })
    await expect(frames.next()).rejects.toThrow('not yours')
    expect(requests).toEqual([])
  })

  it('refuses when the bus is not mounted', async () => {
    const frames = serviceOf({ bus: null }).watch({ userId: 'u-1', ...CALL })
    await expect(frames.next()).rejects.toBeInstanceOf(ServiceUnavailableException)
  })

  it('carries the running tail and later output, and stops with the client', async () => {
    const { bus, requests, published, listeners } = fakeBusOf()
    const relay = commandOutputRelayOf(bus)
    const tail = relay.open({ ...CALL, epoch: 1 })
    tail.push('before\n')
    expect(published).toEqual([])
    const leaving = new AbortController()
    const frames: CommandOutputFrame[] = []
    const reading = readInto({ service: serviceOf({ bus }), frames, signal: leaving.signal })
    await until(() => frames.length === 1)
    tail.push('after\n')
    await until(() => frames.length === 2)
    expect(frames.map(({ offset, text }) => ({ offset, text }))).toEqual([
      { offset: 0, text: 'before\n' },
      { offset: 7, text: 'after\n' },
    ])
    leaving.abort()
    await reading
    const asked = requests.length
    await Bun.sleep(25)
    expect(requests).toHaveLength(asked)
    expect(listeners.size).toBe(0)
  })

  it('recovers output that was lost on the way', async () => {
    const { bus, published, link } = fakeBusOf()
    const tail = commandOutputRelayOf(bus).open({ ...CALL, epoch: 1 })
    tail.push('before\n')
    const leaving = new AbortController()
    const frames: CommandOutputFrame[] = []
    const reading = readInto({ service: serviceOf({ bus }), frames, signal: leaving.signal })
    await until(() => frames.length === 1)
    link.down = true
    tail.push('lost\n')
    await until(() => published.some((frame) => frame.text.includes('lost')))
    link.down = false
    await until(() => frames.map((frame) => frame.text).join('') === 'before\nlost\n')
    leaving.abort()
    await reading
  })

  it('asks for the missing part instead of showing output with a gap', async () => {
    const { bus, requests } = fakeBusOf()
    const leaving = new AbortController()
    const frames: CommandOutputFrame[] = []
    const reading = readInto({ service: serviceOf({ bus }), frames, signal: leaving.signal })
    await until(() => requests.length > 0)
    const publish = (frame: Omit<CommandOutputFrame, 'source'>) =>
      bus.publish({ call: CALL, frame: { source: 'a', ...frame } })
    await publish({ epoch: 2, offset: 0, text: 'one\n' })
    await publish({ epoch: 2, offset: 50, text: 'after a gap\n' })
    await publish({ epoch: 1, offset: 4, text: 'late\n' })
    await until(() => requests.at(-1)?.seen?.end === 4)
    expect(frames.map((frame) => frame.text)).toEqual(['one\n'])
    leaving.abort()
    await reading
  })

  it('ends when the api drains, so an open row does not hold the shutdown', async () => {
    const { bus, requests, listeners } = fakeBusOf()
    const drain = new DrainStateService()
    const signal = new AbortController().signal
    const reading = readInto({ service: serviceOf({ bus, drain }), frames: [], signal })
    await until(() => requests.length > 0)
    drain.beginDrain()
    await reading
    expect(listeners.size).toBe(0)
  })
})
