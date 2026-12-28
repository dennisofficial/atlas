import { describe, expect, it } from 'bun:test'

import { idleReleaseDue } from '../held-idle'
import type { SessionRuntime } from '../ports'

const runtime = {} as SessionRuntime

const due = (args: { summaryRunning: boolean; pendingInput?: boolean }): boolean =>
  idleReleaseDue({
    turnRunning: false,
    runtime,
    pendingInput: args.pendingInput ?? false,
    runningShells: 0,
    runningChildren: 0,
    terminalStreams: 0,
    panelHolds: 0,
    summaryRunning: args.summaryRunning,
  })

describe('idleReleaseDue while a summary runs', () => {
  it('holds the idle release until the summary lands', () => {
    expect(due({ summaryRunning: true })).toBe(false)
    expect(due({ summaryRunning: false })).toBe(true)
  })

  it('still holds for a queued message whether or not a summary runs', () => {
    expect(due({ summaryRunning: true, pendingInput: true })).toBe(false)
    expect(due({ summaryRunning: false, pendingInput: true })).toBe(false)
  })
})
