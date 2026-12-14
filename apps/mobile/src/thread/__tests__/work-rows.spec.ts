import { describe, expect, it } from 'bun:test'

import { ECallState, EEntryKind, type ToolCall } from '@dltech/atlas-client/transcript'
import { toCallId } from '@dltech/atlas-core'

import type { Building } from '../work-rows'
import type { ToolsItem, ThoughtItem } from '../row-types'
import { ERowKind } from '../row-types'
import { workRowOf } from '../work-rows'

const call = ({
  callId,
  name,
  ...overrides
}: Omit<Partial<ToolCall>, 'callId'> & { callId: string; name: string }): ToolCall => ({
  callId: toCallId(callId),
  name,
  input: {},
  output: 'ok',
  modelText: '',
  state: ECallState.Ok,
  note: null,
  at: '2026-11-08T20:00:00.000Z',
  settledAt: '2026-11-08T20:00:02.000Z',
  attachments: [],
  ...overrides,
})

const toolsItem = (id: string, calls: ToolCall[], streaming = false): ToolsItem => ({
  kind: EEntryKind.ToolsRan,
  id,
  run: {
    key: `run_${id}`,
    openedBy: calls[0]?.callId ?? toCallId('call_1'),
    calls,
  },
  streaming,
})

const thoughtItem = (id: string, streaming = false): ThoughtItem => ({
  kind: EEntryKind.ModelThought,
  id,
  text: 'thinking',
  streaming,
  stopped: false,
})

const building = (items: Building['items'], running = false): Building => ({
  items,
  at: undefined,
  startedAt: '2026-11-08T20:00:00.000Z',
  endedAt: '2026-11-08T20:00:05.000Z',
  durationMs: undefined,
  running,
})

describe('workRowOf', () => {
  it('summarises the calls a work segment made', () => {
    const row = workRowOf({
      building: building([
        thoughtItem('t1'),
        toolsItem('r1', [
          call({ callId: 'call_1', name: 'read', input: { path: 'a.ts' } }),
          call({ callId: 'call_2', name: 'bash', input: { command: 'bun test' } }),
        ]),
      ]),
      now: Date.parse('2026-11-08T20:00:09.000Z'),
    })
    expect(row.kind).toBe(ERowKind.Work)
    expect(row.summary).toEqual({ actions: 'Read 1 file, ran 1 command', failures: 0, live: null })
    expect(row.elapsed).toBe('5s')
  })

  it('says what a segment only thought about', () => {
    const row = workRowOf({ building: building([thoughtItem('t1')]), now: 0 })
    expect(row.summary.actions).toBe('Thought')
  })

  it('leaves the actions empty for a segment with no items', () => {
    const row = workRowOf({ building: building([]), now: 0 })
    expect(row.summary.actions).toBe('')
  })

  it('counts the failures and names the running call', () => {
    const row = workRowOf({
      building: building(
        [
          toolsItem('r1', [
            call({
              callId: 'call_1',
              name: 'read',
              input: { path: 'a.ts' },
              state: ECallState.Failed,
            }),
            call({
              callId: 'call_2',
              name: 'bash',
              input: { command: 'bun test' },
              state: ECallState.Pending,
              settledAt: null,
            }),
          ]),
        ],
        true,
      ),
      now: 0,
    })
    expect(row.summary.failures).toBe(1)
    expect(row.summary.live).toBe('Running bun test')
  })
})
