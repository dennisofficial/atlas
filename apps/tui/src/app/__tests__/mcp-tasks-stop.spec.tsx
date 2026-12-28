import {
  EMcpTaskStop,
  mcpTaskStopViewOf,
  type McpTaskRow,
  type McpTaskStopApi,
} from '@dltech/atlas-client/session'
import { testRender } from '@opentui/react/test-utils'
import { describe, expect, it } from 'bun:test'
import React, { act } from 'react'

import { useMcpTasks } from '../use-mcp-tasks'
import { useClickRegion } from '../../ui/hooks/use-click-region'
import { teardown } from '../../ui/markdown/__tests__/harness'

const WIDTH = 60

const HEIGHT = 6

const TASK: McpTaskRow = {
  id: 'task-1',
  server: 'Cubix Hosts',
  serverKey: 'cubix',
  tool: 'check_request',
  startedAt: '2026-12-28T12:00:00.000Z',
}

function Probe(props: { api: McpTaskStopApi }): React.ReactNode {
  const tasks = useMcpTasks({ rows: [TASK], api: props.api, sessionId: 'session-1' })
  const view = tasks.rows[0]
  const stop = mcpTaskStopViewOf(view?.stop ?? EMcpTaskStop.Idle)
  const click = useClickRegion(() => tasks.handleStop(TASK.id))

  return (
    <box flexDirection="column" {...click.handlers}>
      <text>{stop.note === undefined ? stop.label : `${stop.label} ${stop.note}`}</text>
    </box>
  )
}

async function press(api: McpTaskStopApi): Promise<string> {
  const setup = await testRender(<Probe api={api} />, { width: WIDTH, height: HEIGHT })

  try {
    await setup.flush()
    await act(async () => {
      await setup.mockMouse.click(1, 0)
    })
    await setup.flush()
    return setup.captureCharFrame()
  } finally {
    await teardown(setup)
  }
}

describe('stopping an open MCP task', () => {
  it('asks the session to stop that task and says Stopping… at once', async () => {
    const asked: unknown[] = []
    const frame = await press({
      stopMcpTask: (input) => {
        asked.push(input)
        return new Promise(() => undefined)
      },
    })

    expect(asked).toEqual([{ sessionId: 'session-1', taskId: 'task-1' }])
    expect(frame).toContain('Stopping…')
  }, 30_000)

  it('says it could not stop the task, and offers the action again', async () => {
    let attempts = 0
    const frame = await press({
      stopMcpTask: async () => {
        attempts += 1
        throw new Error('refused')
      },
    })

    expect(attempts).toBe(1)
    expect(frame).toContain("Couldn't stop. Try again.")
    expect(frame).toContain('Stop')
  }, 30_000)
})
