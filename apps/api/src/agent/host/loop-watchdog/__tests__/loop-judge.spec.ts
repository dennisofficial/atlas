import { describe, expect, it } from 'bun:test'
import { DEFAULT_LOOP_POLICY, ELoopVerdict, judgeLoop } from '../loop-judge'

const policy = DEFAULT_LOOP_POLICY
const startedAt = 1_000_000

const steadyBeats = ({
  from,
  to,
  every,
}: {
  from: number
  to: number
  every: number
}): number[] => {
  const beats: number[] = []
  for (let at = from; at <= to; at += every) beats.push(at)
  return beats
}

describe('judgeLoop', () => {
  it('is healthy on steady beats', () => {
    const now = startedAt + 300_000
    const beats = steadyBeats({ from: startedAt, to: now, every: 1_000 })
    expect(judgeLoop({ beats, now, startedAt, policy })).toBe(ELoopVerdict.Healthy)
  })

  it('is stalled once the last beat is 30 s old', () => {
    const beats = steadyBeats({ from: startedAt, to: startedAt + 60_000, every: 1_000 })
    const lastBeat = startedAt + 60_000
    expect(judgeLoop({ beats, now: lastBeat + 29_999, startedAt, policy })).toBe(
      ELoopVerdict.Healthy,
    )
    expect(judgeLoop({ beats, now: lastBeat + 30_000, startedAt, policy })).toBe(
      ELoopVerdict.Stalled,
    )
  })

  it('is stalled when no beat ever arrives', () => {
    expect(judgeLoop({ beats: [], now: startedAt + 29_999, startedAt, policy })).toBe(
      ELoopVerdict.Healthy,
    )
    expect(judgeLoop({ beats: [], now: startedAt + 30_000, startedAt, policy })).toBe(
      ELoopVerdict.Stalled,
    )
  })

  it('is starved when beats are sparse after warm-up', () => {
    const now = startedAt + 300_000
    const beats = steadyBeats({ from: now - 120_000, to: now, every: 10_000 })
    expect(judgeLoop({ beats, now, startedAt, policy })).toBe(ELoopVerdict.Starved)
  })

  it('does not call a slow boot starved during warm-up', () => {
    const now = startedAt + 119_999
    const beats = steadyBeats({ from: startedAt, to: now, every: 10_000 })
    expect(judgeLoop({ beats, now, startedAt, policy })).toBe(ELoopVerdict.Healthy)
  })

  it('judges starvation once the window has run', () => {
    const now = startedAt + 120_000
    const beats = steadyBeats({ from: startedAt + 5_000, to: now, every: 10_000 })
    expect(judgeLoop({ beats, now, startedAt, policy })).toBe(ELoopVerdict.Starved)
  })

  it('treats exactly 20% of the beats as healthy and one fewer as starved', () => {
    const now = startedAt + 300_000
    const exact = steadyBeats({ from: now - 23 * 5_000, to: now, every: 5_000 })
    expect(exact).toHaveLength(24)
    expect(judgeLoop({ beats: exact, now, startedAt, policy })).toBe(ELoopVerdict.Healthy)
    expect(judgeLoop({ beats: exact.slice(1), now, startedAt, policy })).toBe(ELoopVerdict.Starved)
  })

  it('ignores beats older than the window', () => {
    const now = startedAt + 300_000
    const old = steadyBeats({ from: startedAt, to: startedAt + 100_000, every: 1_000 })
    const recent = [now - 1_000, now]
    expect(judgeLoop({ beats: [...old, ...recent], now, startedAt, policy })).toBe(
      ELoopVerdict.Starved,
    )
  })
})
