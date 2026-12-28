import { useCallback, useMemo, useRef, useState } from 'react'

import {
  EMcpTaskStop,
  nextMcpTaskStop,
  stopMcpTask,
  type McpTaskRow,
  type McpTaskStopApi,
} from '@dltech/atlas-client/session'

import type { McpTaskView } from '../ui/mcp-tasks-model'

export type McpTasksControl = {
  rows: readonly McpTaskView[]
  handleStop: (taskId: string) => void
}

const NONE: ReadonlyMap<string, EMcpTaskStop> = new Map()

export function useMcpTasks(args: {
  rows: readonly McpTaskRow[]
  api: McpTaskStopApi
  sessionId: string
}): McpTasksControl {
  const [states, setStates] = useState<ReadonlyMap<string, EMcpTaskStop>>(NONE)
  const inFlight = useRef(new Set<string>())

  const handleStop = useCallback(
    (taskId: string) => {
      if (inFlight.current.has(taskId)) return
      inFlight.current.add(taskId)
      setStates((current) =>
        new Map(current).set(
          taskId,
          nextMcpTaskStop({ state: current.get(taskId) ?? EMcpTaskStop.Idle, step: 'press' }),
        ),
      )

      stopMcpTask({ api: args.api, sessionId: args.sessionId, taskId }).then(
        () => {
          setStates((current) =>
            new Map(current).set(
              taskId,
              nextMcpTaskStop({
                state: current.get(taskId) ?? EMcpTaskStop.Idle,
                step: 'answered',
              }),
            ),
          )
        },
        () => {
          inFlight.current.delete(taskId)
          setStates((current) =>
            new Map(current).set(
              taskId,
              nextMcpTaskStop({ state: current.get(taskId) ?? EMcpTaskStop.Idle, step: 'failed' }),
            ),
          )
        },
      )
    },
    [args.api, args.sessionId],
  )

  const rows = useMemo(
    () =>
      args.rows.map((row): McpTaskView => ({ row, stop: states.get(row.id) ?? EMcpTaskStop.Idle })),
    [args.rows, states],
  )

  return useMemo(() => ({ rows, handleStop }), [handleStop, rows])
}
