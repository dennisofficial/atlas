import { beforeEach, describe, expect, it } from 'bun:test'

import {
  COMMAND_OUTPUT_TAIL_CHARACTERS,
  type CommandOutputFrame,
  type CommandOutputInput,
  type CommandOutputWatch,
} from '@dltech/atlas-protocol'

import { COMMAND_OUTPUT_FLUSH_MS, CommandOutputRelay } from '../command-output-relay'
import { FakeClock } from './rig-fakes'

const CALL: CommandOutputInput = { sessionId: 'ses-1', callId: 'cal-1' }
const TTL_MS = 15_000

describe('CommandOutputRelay', () => {
  let clock: FakeClock
  let published: { call: CommandOutputInput; frame: CommandOutputFrame }[]
  let watch: (args?: Partial<CommandOutputWatch>) => void
  let relay: CommandOutputRelay

  beforeEach(() => {
    clock = new FakeClock()
    published = []
    let listener: (watch: CommandOutputWatch) => void = () => undefined
    let sources = 0
    relay = new CommandOutputRelay({
      bus: {
        onWatch: (next) => {
          listener = next
          return () => {
            listener = () => undefined
          }
        },
        publish: async (args) => {
          published.push(args)
        },
      },
      timers: clock,
      newSource: () => `source-${++sources}`,
    })
    watch = (args) => listener({ ...CALL, watcherId: 'w-1', ttlMs: TTL_MS, ...args })
  })

  const frames = (): CommandOutputFrame[] => published.map(({ frame }) => frame)

  it('publishes nothing and arms no timer while nobody watches', () => {
    const tail = relay.open({ ...CALL, epoch: 1 })
    for (let line = 0; line < 1_000; line += 1) tail.push(`line ${line}\n`)
    expect(clock.pendingCount()).toBe(0)
    tail.close()
    expect(published).toEqual([])
    expect(relay.runningCount()).toBe(0)
  })

  it('answers a late watcher with what the command already printed, then streams', () => {
    const tail = relay.open({ ...CALL, epoch: 1 })
    tail.push('before\n')
    watch()
    tail.push('after\n')
    clock.advance(COMMAND_OUTPUT_FLUSH_MS)
    expect(frames()).toEqual([
      { epoch: 1, source: 'source-1', offset: 0, text: 'before\n' },
      { epoch: 1, source: 'source-1', offset: 7, text: 'after\n' },
    ])
    expect(published[0]?.call).toEqual(CALL)
  })

  it('streams to a watcher that came before the command started', () => {
    watch()
    const tail = relay.open({ ...CALL, epoch: 1 })
    tail.push('hi\n')
    clock.advance(COMMAND_OUTPUT_FLUSH_MS)
    expect(frames()).toEqual([{ epoch: 1, source: 'source-1', offset: 0, text: 'hi\n' }])
  })

  it('folds a burst into one frame', () => {
    watch()
    const tail = relay.open({ ...CALL, epoch: 1 })
    for (let index = 0; index < 500; index += 1) tail.push('x')
    clock.advance(COMMAND_OUTPUT_FLUSH_MS)
    expect(frames()).toEqual([{ epoch: 1, source: 'source-1', offset: 0, text: 'x'.repeat(500) }])
  })

  it('sends only the newest tail of a burst larger than the tail', () => {
    watch()
    const tail = relay.open({ ...CALL, epoch: 1 })
    tail.push('a'.repeat(COMMAND_OUTPUT_TAIL_CHARACTERS * 3))
    tail.push('end')
    clock.advance(COMMAND_OUTPUT_FLUSH_MS)
    const [frame] = frames()
    expect(frame?.text).toHaveLength(COMMAND_OUTPUT_TAIL_CHARACTERS)
    expect(frame?.text.endsWith('end')).toBe(true)
    expect(frame?.offset).toBe(COMMAND_OUTPUT_TAIL_CHARACTERS * 2 + 3)
  })

  it('does not send the tail again when a watcher renews with all of it seen', () => {
    const tail = relay.open({ ...CALL, epoch: 1 })
    tail.push('once\n')
    watch()
    watch({ seen: { source: 'source-1', end: 5 } })
    expect(frames()).toHaveLength(1)
    watch({ watcherId: 'w-2' })
    expect(frames()).toHaveLength(2)
  })

  it('sends again only what a renewing watcher missed', () => {
    const tail = relay.open({ ...CALL, epoch: 1 })
    tail.push('before\n')
    watch()
    tail.push('lost\n')
    clock.advance(COMMAND_OUTPUT_FLUSH_MS)
    watch({ seen: { source: 'source-1', end: 7 } })
    expect(frames().at(-1)).toEqual({ epoch: 1, source: 'source-1', offset: 7, text: 'lost\n' })
  })

  it('sends the whole tail to a watcher that saw another source', () => {
    const tail = relay.open({ ...CALL, epoch: 1 })
    tail.push('replayed\n')
    watch({ seen: { source: 'previous-host', end: 400 } })
    expect(frames()).toEqual([{ epoch: 1, source: 'source-1', offset: 0, text: 'replayed\n' }])
  })

  it('stops publishing when the lease runs out', () => {
    const tail = relay.open({ ...CALL, epoch: 1 })
    watch()
    clock.advance(TTL_MS + 1)
    tail.push('unseen\n')
    expect(clock.pendingCount()).toBe(0)
    expect(frames()).toEqual([])
  })

  it('flushes the last output when the command ends', () => {
    watch()
    const tail = relay.open({ ...CALL, epoch: 1 })
    tail.push('bye\n')
    tail.close()
    expect(frames()).toEqual([{ epoch: 1, source: 'source-1', offset: 0, text: 'bye\n' }])
    expect(clock.pendingCount()).toBe(0)
  })

  it('gives a reopened call a new source and ignores its old tail', () => {
    watch()
    const old = relay.open({ ...CALL, epoch: 1 })
    const next = relay.open({ ...CALL, epoch: 1 })
    old.push('stale')
    old.close()
    next.push('fresh')
    clock.advance(COMMAND_OUTPUT_FLUSH_MS)
    expect(frames()).toEqual([{ epoch: 1, source: 'source-2', offset: 0, text: 'fresh' }])
  })

  it('keeps calls and sessions apart', () => {
    watch()
    relay.open({ ...CALL, epoch: 1, callId: 'cal-2' }).push('other call')
    relay.open({ ...CALL, epoch: 1, sessionId: 'ses-2' }).push('other session')
    expect(clock.pendingCount()).toBe(0)
  })

  it('forgets expired leases of calls it never ran', () => {
    for (let index = 0; index < 50; index += 1) watch({ callId: `gone-${index}` })
    clock.advance(TTL_MS + 1)
    watch()
    expect(relay.leaseCount()).toBe(1)
  })
})
