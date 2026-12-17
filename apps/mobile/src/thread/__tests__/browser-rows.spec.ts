import { describe, expect, it } from 'bun:test'

import {
  EAuthor,
  ECallState,
  EEntryKind,
  type ToolCall,
  type ToolRun,
  type TranscriptEntry,
} from '@dltech/atlas-client/transcript'

import { ERowKind, rowsOf } from '../rows'

const call = (args: {
  callId: string
  name: string
  input: unknown
  output: unknown
  at: string
}): ToolCall => ({
  callId: args.callId as ToolCall['callId'],
  name: args.name,
  input: args.input,
  output: args.output,
  modelText: '',
  state: ECallState.Ok,
  note: null,
  at: args.at,
  settledAt: args.at,
  attachments: [],
})

const browserCall = (callId: string, at: string, tabId = 'tab_1'): ToolCall =>
  call({
    callId,
    name: 'browser',
    input: { action: 'click', tabId },
    output: { ok: true, message: 'Clicked', tabId, host: 'dashboard.stripe.com' },
    at,
  })

const shellCall = (callId: string, at: string): ToolCall =>
  call({ callId, name: 'bash', input: { command: 'ls' }, output: 'a.txt', at })

const toolsRan = (key: string, calls: readonly ToolCall[]): TranscriptEntry => ({
  kind: EEntryKind.ToolsRan,
  author: EAuthor.Model,
  key,
  text: '',
  streaming: false,
  interrupted: false,
  run: { key, openedBy: calls[0]?.callId ?? key, calls } as ToolRun,
})

const thought = (key: string): TranscriptEntry => ({
  kind: EEntryKind.ModelThought,
  author: EAuthor.Model,
  key,
  text: 'looking',
  streaming: false,
  heldOpen: false,
  interrupted: false,
})

describe('browser rows', () => {
  it('draws a card for browser calls and a work row for the rest', () => {
    const rows = rowsOf({
      entries: [toolsRan('tools:1', [browserCall('call_1', '2026-12-17T10:00:00.000Z')])],
      working: false,
    })

    expect(rows.map((row) => row.kind)).toEqual([ERowKind.Browser])
    expect(rows[0]).toMatchObject({
      group: {
        title: 'dashboard.stripe.com',
        actions: [{ callId: 'call_1', label: 'Clicked', failed: false }],
      },
      open: false,
    })
  })

  it('groups the browser calls of one run and keeps the other calls out', () => {
    const rows = rowsOf({
      entries: [
        toolsRan('tools:1', [
          browserCall('call_1', '2026-12-17T10:00:00.000Z'),
          browserCall('call_2', '2026-12-17T10:00:01.000Z'),
          shellCall('call_3', '2026-12-17T10:00:02.000Z'),
        ]),
      ],
      working: true,
    })

    expect(rows.map((row) => row.kind)).toEqual([ERowKind.Browser, ERowKind.Work])
    expect(rows[0]).toMatchObject({
      group: { actions: [{ callId: 'call_1' }, { callId: 'call_2' }] },
      open: false,
    })
  })

  it('keeps the newest card open while the turn is working and thinking after it', () => {
    const rows = rowsOf({
      entries: [
        toolsRan('tools:1', [browserCall('call_1', '2026-12-17T10:00:00.000Z')]),
        thought('thought:1'),
      ],
      working: true,
    })

    expect(rows[0]).toMatchObject({ kind: ERowKind.Browser, open: true })
  })

  it('closes the card once the work moves on or the turn ends', () => {
    const movedOn = rowsOf({
      entries: [
        toolsRan('tools:1', [browserCall('call_1', '2026-12-17T10:00:00.000Z')]),
        toolsRan('tools:2', [shellCall('call_2', '2026-12-17T10:00:01.000Z')]),
      ],
      working: true,
    })
    const ended = rowsOf({
      entries: [toolsRan('tools:1', [browserCall('call_1', '2026-12-17T10:00:00.000Z')])],
      working: false,
    })

    expect(movedOn[0]).toMatchObject({ kind: ERowKind.Browser, open: false })
    expect(ended[0]).toMatchObject({ kind: ERowKind.Browser, open: false })
  })
})

describe('browser cards around other calls', () => {
  it('gives every row of a split run an id of its own', () => {
    const rows = rowsOf({
      entries: [
        toolsRan('tools:1', [
          shellCall('call_1', '2026-12-17T10:00:00.000Z'),
          browserCall('call_2', '2026-12-17T10:00:01.000Z'),
          shellCall('call_3', '2026-12-17T10:00:02.000Z'),
        ]),
      ],
      working: false,
    })

    const ids = rows.map((row) => row.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('leaves only the trailing card open when the tab changes', () => {
    const rows = rowsOf({
      entries: [
        toolsRan('tools:1', [
          browserCall('call_1', '2026-12-17T10:00:00.000Z', 'tab_1'),
          browserCall('call_2', '2026-12-17T10:00:01.000Z', 'tab_2'),
        ]),
      ],
      working: true,
    })

    expect(rows.map((row) => [row.kind, 'open' in row ? row.open : undefined])).toEqual([
      [ERowKind.Browser, false],
      [ERowKind.Browser, true],
    ])
  })
})
