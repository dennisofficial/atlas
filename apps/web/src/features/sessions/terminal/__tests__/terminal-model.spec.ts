import { describe, expect, it } from 'bun:test'

import type { TerminalRow } from '@dltech/atlas-protocol'
import { MAX_TERMINALS } from '@dltech/atlas-protocol'

import {
  EMPTY_TERMINALS,
  ETerminalOp,
  ETerminalTabState,
  activeTab,
  advanceCursor,
  applyExit,
  applyLost,
  canOpen,
  closeTab,
  cursorOf,
  outputSliceOf,
  retryDelayMs,
  selectTab,
  tabStateOf,
  withProblem,
  withRows,
} from '../terminal-model'

const row = (overrides: Partial<TerminalRow> = {}): TerminalRow => ({
  terminalId: 't1',
  ordinal: 1,
  name: 'Terminal 1',
  state: 'open',
  exitCode: null,
  signal: null,
  endedReason: null,
  createdAt: 1,
  endedAt: null,
  ...overrides,
})

const loaded = (rows: TerminalRow[]) => withRows({ snapshot: EMPTY_TERMINALS, rows })

describe('terminal model', () => {
  it('starts empty and opens nothing', () => {
    expect(EMPTY_TERMINALS.tabs).toEqual([])
    expect(EMPTY_TERMINALS.loaded).toBe(false)
    expect(EMPTY_TERMINALS.activeId).toBeUndefined()
  })

  it('maps rows to tab states, including a pod-slept end', () => {
    expect(tabStateOf(row())).toBe(ETerminalTabState.Open)
    expect(tabStateOf(row({ state: 'opening' }))).toBe(ETerminalTabState.Opening)
    expect(tabStateOf(row({ state: 'ended', endedReason: 'pod-slept', endedAt: 2 }))).toBe(
      ETerminalTabState.Ended,
    )
  })

  it('keeps the active terminal across a refetch and picks the first live one', () => {
    const first = loaded([row(), row({ terminalId: 't2', ordinal: 2 })])
    const selected = selectTab(first, 't2')
    const refreshed = withRows({
      snapshot: selected,
      rows: [
        row({ state: 'ended', endedReason: 'exited', exitCode: 0 }),
        row({ terminalId: 't2', ordinal: 2 }),
      ],
    })
    expect(refreshed.activeId).toBe('t2')
    expect(withRows({ snapshot: refreshed, rows: [row()] }).activeId).toBe('t1')
  })

  it('counts live terminals for the cap and keeps ended rows', () => {
    const rows = Array.from({ length: MAX_TERMINALS }, (_, index) =>
      row({ terminalId: `t${index}`, ordinal: index + 1 }),
    )
    const full = loaded(rows)
    expect(canOpen(full)).toBe(false)
    const withEnded = loaded([row({ state: 'ended', endedReason: 'exited', exitCode: 3 })])
    expect(canOpen(withEnded)).toBe(true)
    expect(withEnded.tabs.length).toBe(1)
    expect(withEnded.tabs[0]?.state).toBe(ETerminalTabState.Ended)
  })

  it('advances a cursor map by decoded bytes and never rewinds it', () => {
    const cursors = new Map<string, number>()
    expect(cursorOf(cursors, 't1')).toBe(0)
    advanceCursor(cursors, 't1', 12)
    expect(cursorOf(cursors, 't1')).toBe(12)
    advanceCursor(cursors, 't1', 4)
    expect(cursorOf(cursors, 't1')).toBe(12)
  })

  it('slices a frame down to the bytes the cursor has not shown', () => {
    const frame = (offset: number, text: string) => ({
      offset,
      data: new TextEncoder().encode(text),
    })
    const decode = (bytes: Uint8Array | undefined) =>
      bytes === undefined ? undefined : new TextDecoder().decode(bytes)

    expect(decode(outputSliceOf({ ...frame(0, 'hello'), cursor: 0 }))).toBe('hello')
    expect(decode(outputSliceOf({ ...frame(0, 'hello'), cursor: 3 }))).toBe('lo')
    expect(outputSliceOf({ ...frame(0, 'hello'), cursor: 5 })).toBeUndefined()
    expect(outputSliceOf({ ...frame(0, 'hello'), cursor: 9 })).toBeUndefined()
    expect(decode(outputSliceOf({ ...frame(5, 'world'), cursor: 2 }))).toBe('world')
  })

  it('marks a terminal ended with its exit code', () => {
    const ended = applyExit(loaded([row()]), { terminalId: 't1', exitCode: 3, signal: null })
    const tab = activeTab(ended)
    expect(tab?.state).toBe(ETerminalTabState.Ended)
    expect(tab?.row.exitCode).toBe(3)
    expect(tab?.row.endedReason).toBe('exited')
  })

  it('marks one lost terminal ended as pod-slept and leaves the others live', () => {
    const lost = applyLost(loaded([row(), row({ terminalId: 't2', ordinal: 2 })]), 't1')
    expect(lost.tabs[0]?.row.endedReason).toBe('pod-slept')
    expect(lost.tabs[0]?.state).toBe(ETerminalTabState.Ended)
    expect(lost.tabs[1]?.state).toBe(ETerminalTabState.Open)
  })

  it('keeps the terminal snapshot free of read cursors', () => {
    const snapshot = loaded([row()])
    expect(Object.keys(snapshot)).not.toContain('cursors')
  })

  it('drops a closed terminal', () => {
    const both = loaded([row(), row({ terminalId: 't2', ordinal: 2 })])
    const closed = closeTab(selectTab(both, 't2'), 't2')
    expect(closed.tabs.map((tab) => tab.row.terminalId)).toEqual(['t1'])
    expect(closed.activeId).toBe('t1')
  })

  it('doubles the retry delay up to its ceiling', () => {
    expect(retryDelayMs(0)).toBe(1000)
    expect(retryDelayMs(1)).toBe(2000)
    expect(retryDelayMs(2)).toBe(4000)
    expect(retryDelayMs(6)).toBe(15_000)
    expect(retryDelayMs(40)).toBe(15_000)
  })

  it('carries one problem at a time and clears it', () => {
    const problem = { op: ETerminalOp.Write, message: 'pod is asleep' }
    const flagged = withProblem(EMPTY_TERMINALS, problem)
    expect(flagged.problem).toEqual(problem)
    expect(withProblem(flagged, { ...problem })).toBe(flagged)
    expect(withProblem(flagged, undefined).problem).toBeUndefined()
  })
})
