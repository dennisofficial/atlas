import { describe, expect, it } from 'bun:test'

import {
  ECallState,
  EEntryKind,
  type ToolCall,
  type ToolRun,
  workSummaryOf,
} from '@dltech/atlas-client/transcript'

import { ERowKind, type WorkItem } from '../rows'
import { type Building, elapsedOf, stepsOf, workRowOf } from '../work-rows'

const stamp = (seconds: number): string =>
  new Date(Date.parse('2026-11-08T20:00:00.000Z') + seconds * 1000).toISOString()

const call: ToolCall = {
  callId: 'call_1' as ToolCall['callId'],
  name: 'bash',
  input: {},
  output: 'ok',
  modelText: '',
  state: ECallState.Ok,
  note: null,
  at: stamp(0),
  settledAt: stamp(1),
  attachments: [],
}

const item = (): WorkItem => ({
  kind: EEntryKind.ToolsRan,
  id: 'run-1',
  run: { key: 'run-1', openedBy: call.callId, calls: [call] } as ToolRun,
  streaming: false,
})

const building = (extra: Partial<Building> = {}): Building => ({
  items: [item()],
  at: undefined,
  startedAt: stamp(0),
  endedAt: undefined,
  durationMs: undefined,
  running: true,
  ...extra,
})

describe('elapsedOf', () => {
  it('reads the settled duration of an ended turn', () => {
    expect(
      elapsedOf({
        durationMs: 9_000,
        startedAt: stamp(0),
        endedAt: stamp(9),
        running: false,
        now: Date.parse(stamp(600)),
      }),
    ).toBe('9s')
  })

  it('counts up from the start while the work runs', () => {
    const at = (seconds: number): string =>
      elapsedOf({
        durationMs: undefined,
        startedAt: stamp(0),
        endedAt: undefined,
        running: true,
        now: Date.parse(stamp(seconds)),
      })
    expect(at(3)).toBe('3s')
    expect(at(4)).toBe('4s')
  })

  it('stops at the last stamp once the work ended without a duration', () => {
    const args = {
      durationMs: undefined,
      startedAt: stamp(0),
      endedAt: stamp(5),
      running: false,
      now: Date.parse(stamp(60)),
    }
    expect(elapsedOf(args)).toBe('5s')
  })

  it('has nothing to say without a start', () => {
    expect(
      elapsedOf({
        durationMs: undefined,
        startedAt: undefined,
        endedAt: undefined,
        running: true,
        now: Date.parse(stamp(3)),
      }),
    ).toBe('')
  })
})

describe('workRowOf', () => {
  it('carries the stamps a row needs instead of a rendered duration', () => {
    const row = workRowOf({ building: building() })

    expect(row).toEqual({
      kind: ERowKind.Work,
      id: 'work:run-1',
      items: [item()],
      summary: workSummaryOf(stepsOf([item()])),
      running: true,
      durationMs: undefined,
      startedAt: stamp(0),
      endedAt: undefined,
    })
    expect(row).not.toHaveProperty('elapsed')
  })

  it('reads the same for two snapshots that only a moving clock separated', () => {
    const first = workRowOf({ building: building() })
    const second = workRowOf({ building: building() })

    expect(second).toEqual(first)
  })
})
