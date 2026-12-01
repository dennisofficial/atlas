import { describe, expect, it } from 'bun:test'
import {
  CHECKPOINT_EVERY_EVENTS,
  MIN_CHECKPOINT_EVENTS,
  initialHostState,
  type HostState,
  type LogHead,
} from '@dltech/atlas-core'
import type { ControlPlane } from '@dltech/atlas-control'

import type { HostTimers } from '../../ports'
import { CheckpointWriter, ECheckpointReason } from '../checkpoint-writer'

const hashOf = (seq: number): LogHead['hash'] => `h${seq}`.padEnd(64, '0') as LogHead['hash']

const rig = (
  options: { events?: number; failWrites?: boolean; slowMs?: number; huge?: boolean } = {},
) => {
  let state: HostState = {
    ...initialHostState,
    threadId: 'thread-1',
    atSeq: 0,
    eventsFolded: 0,
    pluginViews: options.huge === true ? { 'big-view': { text: 'x'.repeat(1024 * 1024 + 1) } } : {},
  }
  const writes: { atSeq: number; headHash: string; stateBytes: number }[] = []
  const warnings: string[] = []
  const pending: (() => void)[] = []
  const timers: HostTimers = {
    now: () => 0,
    setTimeout: (handler: () => void) => {
      pending.push(handler)
      return pending.length
    },
    clearTimeout: () => undefined,
    random: () => 0.5,
  }
  const release: { resolve?: () => void } = {}
  const plane = {
    writeCheckpoint: async (row: { atSeq: number; headHash: string; stateBytes: number }) => {
      writes.push({ atSeq: row.atSeq, headHash: row.headHash, stateBytes: row.stateBytes })
      if (options.failWrites === true) throw new Error('the store is down')
      if (options.slowMs !== undefined)
        await new Promise<void>((resolve) => (release.resolve = resolve))
      return { written: true }
    },
  } as unknown as ControlPlane
  const writer = new CheckpointWriter({
    plane,
    threadId: 'thread-1',
    epoch: 1,
    foldVersion: '1',
    timers,
    source: {
      hostState: () => state,
      currentHead: () => ({ seq: state.atSeq, hash: hashOf(state.atSeq) }),
    },
    log: { warn: ({ message }: { message: string }) => warnings.push(message) } as never,
  })
  const advance = (events: number): void => {
    state = { ...state, atSeq: state.atSeq + events, eventsFolded: state.eventsFolded + events }
    writer.onCommitted({ events, bytes: 100 })
  }
  return { writer, writes, warnings, advance, pending, release }
}

describe('CheckpointWriter', () => {
  it('writes nothing for a small thread', async () => {
    const { writer, writes, advance } = rig()

    advance(MIN_CHECKPOINT_EVENTS - 1)
    writer.request(ECheckpointReason.TurnEnd)
    await writer.flush({ capMs: 10 })

    expect(writes).toEqual([])
  })

  it('writes once past the event threshold and not before it', async () => {
    const { writer, writes, advance } = rig()

    advance(MIN_CHECKPOINT_EVENTS)
    advance(CHECKPOINT_EVERY_EVENTS - MIN_CHECKPOINT_EVENTS - 1)
    await writer.flush({ capMs: 10 })
    expect(writes).toEqual([])

    advance(1)
    await writer.flush({ capMs: 10 })
    expect(writes.map((write) => write.atSeq)).toEqual([CHECKPOINT_EVERY_EVENTS])
  })

  it('writes the row of a small child at its end', async () => {
    const { writer, writes, advance } = rig()

    advance(MIN_CHECKPOINT_EVENTS - 200)
    writer.request(ECheckpointReason.ChildEnd)
    await writer.flush({ capMs: 10 })

    expect(writes.map((write) => write.atSeq)).toEqual([MIN_CHECKPOINT_EVENTS - 200])
  })

  it('writes at a turn end whatever the threshold says', async () => {
    const { writer, writes, advance } = rig()

    advance(MIN_CHECKPOINT_EVENTS + 5)
    writer.request(ECheckpointReason.TurnEnd)
    await writer.flush({ capMs: 10 })

    expect(writes.map((write) => write.atSeq)).toEqual([MIN_CHECKPOINT_EVENTS + 5])
  })

  it('does not write the same head twice', async () => {
    const { writer, writes, advance } = rig()

    advance(MIN_CHECKPOINT_EVENTS + 5)
    writer.request(ECheckpointReason.TurnEnd)
    await writer.flush({ capMs: 10 })
    writer.request(ECheckpointReason.Drain)
    await writer.flush({ capMs: 10 })

    expect(writes).toHaveLength(1)
  })

  it('keeps one write in flight and writes the newer head after it', async () => {
    const { writer, writes, advance, release } = rig({ slowMs: 1 })

    advance(MIN_CHECKPOINT_EVENTS + 5)
    writer.request(ECheckpointReason.TurnEnd)
    advance(10)
    writer.request(ECheckpointReason.TurnEnd)
    expect(writes).toHaveLength(1)

    release.resolve?.()
    await new Promise((resolve) => setTimeout(resolve, 0))
    release.resolve?.()
    await writer.flush({ capMs: 10 })

    expect(writes.map((write) => write.atSeq)).toEqual([
      MIN_CHECKPOINT_EVENTS + 5,
      MIN_CHECKPOINT_EVENTS + 15,
    ])
  })

  it('returns from a flush at its cap while a write is still running', async () => {
    const { writer, advance, pending, release } = rig({ slowMs: 1 })
    advance(MIN_CHECKPOINT_EVENTS + 5)
    writer.request(ECheckpointReason.Drain)

    const flushed = writer.flush({ capMs: 2000 })
    pending.at(-1)?.()
    await flushed

    release.resolve?.()
    expect(pending.length).toBeGreaterThan(0)
  })

  it('writes a valid state above a megabyte in full', async () => {
    const { writer, writes, warnings, advance } = rig({ huge: true })

    advance(MIN_CHECKPOINT_EVENTS + 5)
    writer.request(ECheckpointReason.TurnEnd)
    await writer.flush({ capMs: 10 })

    expect(warnings).toEqual([])
    expect(writes).toHaveLength(1)
    expect(writes[0]?.stateBytes).toBeGreaterThan(1024 * 1024)
  })

  it('ignores a failed write and warns', async () => {
    const { writer, writes, warnings, advance } = rig({ failWrites: true })

    advance(MIN_CHECKPOINT_EVENTS + 5)
    writer.request(ECheckpointReason.TurnEnd)
    await writer.flush({ capMs: 10 })

    expect(writes).toHaveLength(1)
    expect(warnings.join('\n')).toContain('failed')
  })
})
