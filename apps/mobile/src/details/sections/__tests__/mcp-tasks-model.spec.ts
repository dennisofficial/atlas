import { describe, expect, it } from 'bun:test'

import {
  EMcpTaskStop,
  MCP_TASK_STOP_FAILED,
  MCP_TASK_STOPPING,
} from '@dltech/atlas-session-details'

import { mcpTaskRowViewOf, mcpTaskStopLabelOf } from '../mcp-tasks-model'

const STARTED_AT = '2026-12-28T10:00:00.000Z'
const START_MS = Date.parse(STARTED_AT)

const row = {
  id: 'task_1',
  server: 'Cubix Hosts',
  serverKey: 'cubix-hosts',
  tool: 'check_request',
  startedAt: STARTED_AT,
}

describe('mcpTaskRowViewOf', () => {
  it('counts the elapsed time up from the task start', () => {
    const first = mcpTaskRowViewOf({ row, state: EMcpTaskStop.Idle, now: START_MS + 134_000 })
    const second = mcpTaskRowViewOf({ row, state: EMcpTaskStop.Idle, now: START_MS + 135_000 })
    expect(first.elapsed).toBe('2m 14s')
    expect(second.elapsed).toBe('2m 15s')
  })

  it('names the tool and its server apart from the status message', () => {
    const view = mcpTaskRowViewOf({
      row: { ...row, statusMessage: 'Waiting for approval' },
      state: EMcpTaskStop.Idle,
      now: START_MS,
    })
    expect(view).toMatchObject({
      id: 'task_1',
      tool: 'check_request',
      server: 'Cubix Hosts',
      statusMessage: 'Waiting for approval',
    })
  })

  it('has no status message when the server sent none', () => {
    const view = mcpTaskRowViewOf({ row, state: EMcpTaskStop.Idle, now: START_MS })
    expect(view.statusMessage).toBeUndefined()
  })

  it('shows Stop while idle', () => {
    const view = mcpTaskRowViewOf({ row, state: EMcpTaskStop.Idle, now: START_MS })
    expect(view.stop).toEqual({ label: 'Stop', note: undefined, busy: false, repeat: true })
  })

  it('shows Stopping while the stop is in flight', () => {
    const view = mcpTaskRowViewOf({ row, state: EMcpTaskStop.Stopping, now: START_MS })
    expect(view.stop.label).toBe(MCP_TASK_STOPPING)
    expect(view.stop.busy).toBe(true)
    expect(view.stop.note).toBeUndefined()
  })

  it('keeps Stopping after the call answers, until the row leaves', () => {
    const view = mcpTaskRowViewOf({ row, state: EMcpTaskStop.Stopping, now: START_MS })
    expect(view.stop.note).toBeUndefined()
    expect(view.stop.repeat).toBe(false)
  })

  it('shows the failure note and lets the reader try again', () => {
    const view = mcpTaskRowViewOf({ row, state: EMcpTaskStop.Failed, now: START_MS })
    expect(view.stop).toEqual({
      label: 'Stop',
      note: MCP_TASK_STOP_FAILED,
      busy: false,
      repeat: true,
    })
  })

  it('leaves elapsed null when the start cannot be read', () => {
    const view = mcpTaskRowViewOf({
      row: { ...row, startedAt: 'not a date' },
      state: EMcpTaskStop.Idle,
      now: START_MS,
    })
    expect(view.elapsed).toBeNull()
  })
})

describe('mcpTaskStopLabelOf', () => {
  it('names the tool and the server for VoiceOver', () => {
    const view = mcpTaskRowViewOf({ row, state: EMcpTaskStop.Idle, now: START_MS })
    expect(mcpTaskStopLabelOf(view)).toBe('Stop check_request on Cubix Hosts')
  })

  it('says what is happening while the stop is in flight', () => {
    const view = mcpTaskRowViewOf({ row, state: EMcpTaskStop.Stopping, now: START_MS })
    expect(mcpTaskStopLabelOf(view)).toBe('Stopping check_request on Cubix Hosts')
  })
})
