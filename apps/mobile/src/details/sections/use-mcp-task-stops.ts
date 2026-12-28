import {
  EMcpTaskStop,
  type McpTaskStopStep,
  nextMcpTaskStop,
  stopMcpTask,
} from '@dltech/atlas-session-details'
import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '../../auth/auth-provider'

export type McpTaskStopActions = {
  stateOf: (taskId: string) => EMcpTaskStop
  stop: (taskId: string) => Promise<void>
}

type McpTaskStopStates = Readonly<Record<string, EMcpTaskStop>>

const nextStates = (args: {
  states: McpTaskStopStates
  taskId: string
  step: McpTaskStopStep
}): McpTaskStopStates => ({
  ...args.states,
  [args.taskId]: nextMcpTaskStop({
    state: args.states[args.taskId] ?? EMcpTaskStop.Idle,
    step: args.step,
  }),
})

const heldTaskIdsOf = (args: {
  states: McpTaskStopStates
  taskIds: readonly string[]
}): McpTaskStopStates => {
  const open = new Set(args.taskIds)
  const held = Object.entries(args.states)
  const kept = held.filter(([taskId]) => open.has(taskId))
  return kept.length === held.length ? args.states : Object.fromEntries(kept)
}

export const useMcpTaskStops = (args: {
  sessionId: string
  taskIds: readonly string[]
}): McpTaskStopActions => {
  const { api } = useAuth()
  const { sessionId, taskIds } = args
  const [states, setStates] = useState<McpTaskStopStates>({})

  useEffect(() => {
    setStates((held) => heldTaskIdsOf({ states: held, taskIds }))
  }, [taskIds])

  const stop = useCallback(
    async (taskId: string) => {
      if (api === undefined) return
      setStates((held) => nextStates({ states: held, taskId, step: 'press' }))
      try {
        await stopMcpTask({
          api: { stopMcpTask: (input) => api.sessions.stopMcpTask.mutate(input) },
          sessionId,
          taskId,
        })
        setStates((held) => nextStates({ states: held, taskId, step: 'answered' }))
      } catch {
        setStates((held) => nextStates({ states: held, taskId, step: 'failed' }))
      }
    },
    [api, sessionId],
  )

  const stateOf = useCallback((taskId: string) => states[taskId] ?? EMcpTaskStop.Idle, [states])

  return { stateOf, stop }
}
