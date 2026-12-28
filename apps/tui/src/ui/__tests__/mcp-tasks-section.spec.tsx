import { EMcpTaskStop } from '@dltech/atlas-client/session'
import { testRender } from '@opentui/react/test-utils'
import { describe, expect, it } from 'bun:test'
import { act } from 'react'

import type { McpTaskRow } from '@dltech/atlas-client/session'
import { McpTasksSection } from '../components/sidebar/mcp-tasks'
import type { McpTaskView } from '../mcp-tasks-model'
import { teardown } from '../markdown/__tests__/harness'

const STARTED_AT = '2026-12-28T12:00:00.000Z'

const NOW = Date.parse(STARTED_AT) + 134_000

const TASK: McpTaskRow = {
  id: 'task-1',
  server: 'Cubix Hosts',
  serverKey: 'cubix',
  tool: 'check_request',
  statusMessage: 'Waiting for approval',
  startedAt: STARTED_AT,
}

const view = (over: Partial<McpTaskView> = {}): McpTaskView => ({
  row: TASK,
  stop: EMcpTaskStop.Idle,
  ...over,
})

async function frameOf(args: {
  rows: readonly McpTaskView[]
  cells?: number
  onStop?: (taskId: string) => void
}): Promise<string[]> {
  const cells = args.cells ?? 36
  const setup = await testRender(
    <box flexDirection="row" width={cells + 8} height={12}>
      <McpTasksSection
        rows={args.rows}
        now={NOW}
        cells={cells}
        {...(args.onStop === undefined ? {} : { onStop: args.onStop })}
      />
    </box>,
    { width: cells + 8, height: 12 },
  )

  try {
    await setup.flush()
    return setup.captureCharFrame().split('\n')
  } finally {
    await teardown(setup)
  }
}

const has = (rows: readonly string[], text: string): boolean =>
  rows.some((row) => row.includes(text))

describe('the MCP tasks section of the sidebar', () => {
  it('is not there at all while no task is open', async () => {
    const rows = await frameOf({ rows: [] })

    expect(has(rows, 'MCP TASKS')).toBe(false)
  })

  it('names the task by its server and tool, and counts what is open', async () => {
    const rows = await frameOf({ rows: [view()], cells: 48 })

    expect(has(rows, 'MCP TASKS')).toBe(true)
    expect(has(rows, 'Cubix Hosts check_request')).toBe(true)
    expect(has(rows, '1')).toBe(true)
  })

  it('says how long it has run and offers Stop', async () => {
    const rows = await frameOf({ rows: [view()] })

    expect(has(rows, '2m 14s')).toBe(true)
    expect(has(rows, 'Stop')).toBe(true)
  })

  it("shows the server's own status message under the row", async () => {
    const rows = await frameOf({ rows: [view()] })

    expect(has(rows, 'Waiting for approval')).toBe(true)
  })

  it('says Stopping… as soon as the operator asks, and stops offering the action', async () => {
    const rows = await frameOf({ rows: [view({ stop: EMcpTaskStop.Stopping })] })

    expect(has(rows, 'Stopping…')).toBe(true)
    expect(has(rows, 'Stop ')).toBe(false)
  })

  it('says the stop did not land, and still offers it again', async () => {
    const rows = await frameOf({ rows: [view({ stop: EMcpTaskStop.Failed })] })

    expect(has(rows, "Couldn't stop. Try again.")).toBe(true)
    expect(has(rows, 'Stop')).toBe(true)
  })

  it('truncates a long tool name and status message to the column', async () => {
    const rows = await frameOf({
      rows: [
        view({
          row: {
            ...TASK,
            tool: 'a_tool_name_that_cannot_fit_on_a_narrow_sidebar',
            statusMessage: 'The server is waiting for a person to approve this change, at length',
          },
        }),
      ],
      cells: 24,
    })

    expect(has(rows, '…')).toBe(true)
    expect(has(rows, 'narrow_sidebar')).toBe(false)
    expect(has(rows, 'approve this change')).toBe(false)
    for (const row of rows) expect([...row.trimEnd()].length).toBeLessThanOrEqual(24)
  })

  it('asks to stop the task it was pressed on', async () => {
    const pressed: string[] = []
    const cells = 36
    const setup = await testRender(
      <box flexDirection="row" width={cells + 8} height={12}>
        <McpTasksSection
          rows={[view({ row: { ...TASK, id: 'task-9' } })]}
          now={NOW}
          cells={cells}
          onStop={(taskId) => pressed.push(taskId)}
        />
      </box>,
      { width: cells + 8, height: 12 },
    )

    try {
      await setup.flush()
      const rows = setup.captureCharFrame().split('\n')
      const row = rows.findIndex((line) => line.includes('Cubix Hosts'))
      const column = (rows[row] ?? '').indexOf('Stop')

      expect(row).toBeGreaterThanOrEqual(0)
      expect(column).toBeGreaterThanOrEqual(0)

      await act(async () => {
        await setup.mockMouse.click(column, row)
      })
      await setup.flush()

      expect(pressed).toEqual(['task-9'])
    } finally {
      await teardown(setup)
    }
  }, 30_000)
})
