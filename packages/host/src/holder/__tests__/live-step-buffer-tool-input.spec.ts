import { beforeEach, describe, expect, it } from 'bun:test'

import { EStepEndReason, toCallId } from '@dltech/atlas-core'
import { EStreamBlockKind, type LiveFrame } from '@dltech/atlas-protocol'

import { LIVE_FLUSH_MS, LIVE_STEP_CAP_BYTES, LiveStepBuffer } from '../live-step-buffer'
import { FakeClock } from './rig-fakes'

const key = { runId: 'run-1', step: 0, attempt: 0 }
const EPOCH = 3
const flushMicrotasks = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('LiveStepBuffer tool input', () => {
  let clock: FakeClock
  let frames: LiveFrame[]
  let buffer: LiveStepBuffer
  let failEmit: boolean

  const toolStart = (args: { callId: string; name: string; at?: typeof key }) =>
    buffer.push({
      type: 'chunk',
      key: args.at ?? key,
      chunk: { type: 'tool-input-start', callId: toCallId(args.callId), name: args.name },
    })

  const toolInput = (args: { callId: string; text: string; at?: typeof key }) =>
    buffer.push({
      type: 'chunk',
      key: args.at ?? key,
      chunk: { type: 'tool-input-delta', callId: toCallId(args.callId), text: args.text },
    })

  const deltas = () => frames.flatMap((frame) => (frame.type === 'delta' ? [frame] : []))

  beforeEach(() => {
    clock = new FakeClock()
    frames = []
    failEmit = false
    buffer = new LiveStepBuffer({
      timers: clock,
      emit: async (frame) => {
        frames.push(frame)
        if (failEmit) throw new Error('redis down')
      },
      headSeq: () => 7,
      epoch: EPOCH,
    })
    buffer.push({ type: 'step-start', key })
  })

  it('streams tool input as a tool-input block named after its start chunk', () => {
    toolStart({ callId: 'c1', name: 'write' })
    expect(deltas()).toEqual([])
    toolInput({ callId: 'c1', text: '{"file_path":"a' })
    clock.advance(LIVE_FLUSH_MS)
    toolInput({ callId: 'c1', text: '.md"}' })
    clock.advance(LIVE_FLUSH_MS)
    expect(
      deltas().map((frame) => [frame.block, frame.kind, frame.tool, frame.from, frame.text]),
    ).toEqual([
      ['c1', EStreamBlockKind.ToolInput, 'write', 0, '{"file_path":"a'],
      ['c1', EStreamBlockKind.ToolInput, 'write', 15, '.md"}'],
    ])
  })

  it('ignores tool input whose start was never seen and leaves tool off text frames', () => {
    toolInput({ callId: 'c9', text: '{"a":1}' })
    buffer.push({ type: 'chunk', key, chunk: { type: 'text-delta', id: 'b1', text: 'Hi' } })
    expect(deltas()).toHaveLength(1)
    expect(deltas()[0]).not.toHaveProperty('tool')
  })

  it('forgets tool names with the step', () => {
    toolStart({ callId: 'c1', name: 'write' })
    buffer.push({ type: 'step-end', key, reason: EStepEndReason.Finished })
    const next = { ...key, step: 1 }
    buffer.push({ type: 'step-start', key: next })
    toolInput({ callId: 'c1', text: '{}', at: next })
    expect(deltas()).toEqual([])
  })

  it('counts tool input against the step cap', () => {
    toolStart({ callId: 'c1', name: 'write' })
    toolInput({ callId: 'c1', text: 'x'.repeat(LIVE_STEP_CAP_BYTES) })
    toolInput({ callId: 'c1', text: 'y' })
    expect(deltas()).toHaveLength(1)
    toolInput({ callId: 'c1', text: 'z' })
    expect(deltas()).toHaveLength(1)
  })

  it('repeats the tool name when a failed emit resyncs from zero', async () => {
    toolStart({ callId: 'c1', name: 'write' })
    toolInput({ callId: 'c1', text: 'ab' })
    failEmit = true
    clock.advance(LIVE_FLUSH_MS)
    toolInput({ callId: 'c1', text: 'cd' })
    await flushMicrotasks()
    failEmit = false
    clock.advance(LIVE_FLUSH_MS)
    await flushMicrotasks()
    expect(frames.at(-1)).toMatchObject({ type: 'delta', tool: 'write', from: 0, text: 'abcd' })
  })
})
