import { describe, expect, it } from 'bun:test'

import { EMcpTaskStatus } from '@dltech/atlas-core'
import type { SessionMcpTask } from '@dltech/atlas-protocol'

import { orderedMcpTaskRows } from '@dltech/atlas-client/session'
import { sessionViewModelOf } from '../session-view-model'
import { sessionViewFixture } from './session-view.fixture'

const task = (overrides: Partial<SessionMcpTask>): SessionMcpTask => ({
  id: 'task-1',
  threadId: 'thread-1',
  toolCallId: 'call-1',
  server: 'cubix-hosts',
  tool: 'check_request',
  status: EMcpTaskStatus.Working,
  startedAt: '2026-12-28T15:01:46.000Z',
  ...overrides,
})

describe('orderedMcpTaskRows', () => {
  it('makes one row per open task, newest first', () => {
    const rows = orderedMcpTaskRows([
      task({ id: 'old', toolCallId: 'call-old', startedAt: '2026-12-28T15:00:00.000Z' }),
      task({ id: 'new', toolCallId: 'call-new', startedAt: '2026-12-28T15:02:00.000Z' }),
    ])

    expect(rows.map((row) => row.id)).toEqual(['new', 'old'])
  })

  it('shows the server as a title and keeps its roster name for the icon', () => {
    const [row] = orderedMcpTaskRows([task({})])

    expect(row).toEqual({
      id: 'task-1',
      server: 'Cubix Hosts',
      serverKey: 'cubix-hosts',
      tool: 'check_request',
      startedAt: '2026-12-28T15:01:46.000Z',
    })
  })

  it('carries the status message only when the server sent one', () => {
    const [waiting] = orderedMcpTaskRows([task({ statusMessage: 'Waiting for approval' })])
    const [quiet] = orderedMcpTaskRows([task({})])

    expect(waiting?.statusMessage).toBe('Waiting for approval')
    expect(quiet === undefined ? 'missing' : 'statusMessage' in quiet).toBe(false)
  })
})

describe('sessionViewModelOf with open MCP tasks', () => {
  it('keeps the tasks in their own rows, apart from the background counts', () => {
    const view = {
      ...sessionViewFixture,
      mcpTasks: [task({ id: 'a', toolCallId: 'call-a' }), task({ id: 'b', toolCallId: 'call-b' })],
    }

    const model = sessionViewModelOf(view)

    expect(model.mcpTaskRows.map((row) => row.id)).toEqual(['a', 'b'])
    expect(model.shells).toEqual({ running: 0, awaitingInput: false, labels: [], rows: [] })
    expect(model.shellRows).toEqual([])
    expect(model.serviceRows).toEqual([])
  })

  it('has no task rows when every task has ended', () => {
    const model = sessionViewModelOf({ ...sessionViewFixture, mcpTasks: [] })

    expect(model.mcpTaskRows).toEqual([])
  })

  it('has no task rows without a view', () => {
    expect(sessionViewModelOf(undefined).mcpTaskRows).toEqual([])
  })
})
