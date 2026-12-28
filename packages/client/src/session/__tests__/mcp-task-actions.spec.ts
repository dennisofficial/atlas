import { describe, expect, it } from 'bun:test'

import type { SessionStopMcpTaskInput, SessionStopMcpTaskOutput } from '@dltech/atlas-protocol'

import {
  EMcpTaskStop,
  MCP_TASK_STOP_FAILED,
  MCP_TASK_STOPPING,
  mcpTaskStopViewOf,
  nextMcpTaskStop,
  stopMcpTask,
} from '../mcp-task-actions'

const recordingApi = (calls: SessionStopMcpTaskInput[], answer: SessionStopMcpTaskOutput) => ({
  stopMcpTask: (input: SessionStopMcpTaskInput): Promise<SessionStopMcpTaskOutput> => {
    calls.push(input)
    return Promise.resolve(answer)
  },
})

describe('stopMcpTask', () => {
  it('posts the session and task id to the stop mutation', async () => {
    const calls: SessionStopMcpTaskInput[] = []

    await stopMcpTask({
      api: recordingApi(calls, { stopped: true }),
      sessionId: 's1',
      taskId: 'task-1',
    })

    expect(calls).toEqual([{ sessionId: 's1', taskId: 'task-1' }])
  })

  it('treats a task that had already ended as stopped', async () => {
    const calls: SessionStopMcpTaskInput[] = []

    await stopMcpTask({
      api: recordingApi(calls, { stopped: false }),
      sessionId: 's1',
      taskId: 'task-1',
    })

    expect(calls).toHaveLength(1)
  })

  it('passes a failure on to the caller', async () => {
    const api = {
      stopMcpTask: (): Promise<SessionStopMcpTaskOutput> => Promise.reject(new Error('offline')),
    }

    await expect(stopMcpTask({ api, sessionId: 's1', taskId: 'task-1' })).rejects.toThrow('offline')
  })
})

describe('nextMcpTaskStop', () => {
  it('starts stopping when pressed', () => {
    expect(nextMcpTaskStop({ state: EMcpTaskStop.Idle, step: 'press' })).toBe(EMcpTaskStop.Stopping)
  })

  it('keeps stopping when the server answered, because the row leaves with the next view', () => {
    expect(nextMcpTaskStop({ state: EMcpTaskStop.Stopping, step: 'answered' })).toBe(
      EMcpTaskStop.Stopping,
    )
  })

  it('is failed when the stop call failed', () => {
    expect(nextMcpTaskStop({ state: EMcpTaskStop.Stopping, step: 'failed' })).toBe(
      EMcpTaskStop.Failed,
    )
  })

  it('stops again from failed, so a repeat is a second attempt', () => {
    expect(nextMcpTaskStop({ state: EMcpTaskStop.Failed, step: 'press' })).toBe(
      EMcpTaskStop.Stopping,
    )
  })
})

describe('mcpTaskStopViewOf', () => {
  it('offers Stop and nothing else while idle', () => {
    expect(mcpTaskStopViewOf(EMcpTaskStop.Idle)).toEqual({
      label: 'Stop',
      note: undefined,
      busy: false,
      repeat: true,
    })
  })

  it('says Stopping… at once and cannot be pressed again', () => {
    expect(mcpTaskStopViewOf(EMcpTaskStop.Stopping)).toEqual({
      label: MCP_TASK_STOPPING,
      note: undefined,
      busy: true,
      repeat: false,
    })
    expect(MCP_TASK_STOPPING).toBe('Stopping…')
  })

  it('says why it failed and can be repeated', () => {
    expect(mcpTaskStopViewOf(EMcpTaskStop.Failed)).toEqual({
      label: 'Stop',
      note: MCP_TASK_STOP_FAILED,
      busy: false,
      repeat: true,
    })
    expect(MCP_TASK_STOP_FAILED).toBe("Couldn't stop. Try again.")
  })
})
