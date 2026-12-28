import type { SessionStopMcpTaskInput, SessionStopMcpTaskOutput } from '@dltech/atlas-protocol'

export enum EMcpTaskStop {
  Idle = 'idle',
  Stopping = 'stopping',
  Failed = 'failed',
}

export const MCP_TASK_STOPPING = 'Stopping…'

export const MCP_TASK_STOP_FAILED = "Couldn't stop. Try again."

export type McpTaskStopApi = {
  stopMcpTask(input: SessionStopMcpTaskInput): Promise<SessionStopMcpTaskOutput>
}

export type McpTaskStopView = {
  label: string
  note: string | undefined
  busy: boolean
  repeat: boolean
}

export type McpTaskStopStep = 'press' | 'answered' | 'failed'

const STOP_LABEL = 'Stop'

export const nextMcpTaskStop = (args: {
  state: EMcpTaskStop
  step: McpTaskStopStep
}): EMcpTaskStop => {
  if (args.step === 'press') return EMcpTaskStop.Stopping
  if (args.step === 'answered') return EMcpTaskStop.Idle
  return EMcpTaskStop.Failed
}

export const mcpTaskStopViewOf = (state: EMcpTaskStop): McpTaskStopView => {
  if (state === EMcpTaskStop.Stopping)
    return { label: MCP_TASK_STOPPING, note: undefined, busy: true, repeat: false }
  if (state === EMcpTaskStop.Failed)
    return { label: STOP_LABEL, note: MCP_TASK_STOP_FAILED, busy: false, repeat: true }
  return { label: STOP_LABEL, note: undefined, busy: false, repeat: true }
}

export const stopMcpTask = async (args: {
  api: McpTaskStopApi
  sessionId: string
  taskId: string
}): Promise<void> => {
  await args.api.stopMcpTask({ sessionId: args.sessionId, taskId: args.taskId })
}
