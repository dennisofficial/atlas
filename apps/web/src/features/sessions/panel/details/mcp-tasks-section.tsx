'use client'

import { useState } from 'react'

import {
  crewElapsedOf,
  EMcpTaskStop,
  mcpTaskStopViewOf,
  nextMcpTaskStop,
  stopMcpTask,
  type McpTaskRow,
  type McpTaskStopApi,
  type McpTaskStopStep,
} from '@dltech/atlas-session-details'
import { Button } from '@dltech/atlas-ui/components/button'

import { useNow } from '@/features/threads/data/use-now'
import { sessionsApi } from '../../data/sessions-api'
import { useSessionPaneValue } from '../pane-value'
import { Reveal } from './reveal'
import { Dot, FoldedRows, Row, SectionHead } from './rows'

function TaskRow({
  task,
  now,
  state,
  onStop,
}: {
  task: McpTaskRow
  now: number
  state: EMcpTaskStop
  onStop: (() => void) | undefined
}) {
  const stop = mcpTaskStopViewOf(state)
  const status = stop.busy ? stop.label : task.statusMessage
  return (
    <Row
      leading={<Dot className="bg-success" />}
      title={
        <span className="flex items-baseline gap-1">
          <span className="max-w-1/2 shrink-0 truncate" title={task.server}>
            {task.server}
          </span>
          <span className="truncate font-mono text-xs text-muted-foreground" title={task.tool}>
            {task.tool}
          </span>
        </span>
      }
      meta={
        status ? (
          <span aria-live="polite" title={status}>
            {status}
          </span>
        ) : undefined
      }
      note={
        stop.note === undefined ? undefined : (
          <span role="alert" className="whitespace-normal">
            {stop.note}
          </span>
        )
      }
      trailing={crewElapsedOf({ startedAt: task.startedAt, endedAt: undefined, now })}
      actionsVisible
      actions={
        onStop === undefined ? undefined : (
          <Button
            type="button"
            size="row"
            variant="ghost"
            aria-label={`Stop ${task.tool} on ${task.server}`}
            aria-busy={stop.busy}
            data-mcp-task-stop={task.id}
            className="relative max-md:min-w-11 max-md:after:absolute max-md:after:inset-x-0 max-md:after:top-0 max-md:after:min-h-11 motion-reduce:transition-none"
            disabled={!stop.repeat}
            onClick={onStop}
          >
            Stop
          </Button>
        )
      }
    />
  )
}

function TaskList({
  rows,
  api,
  sessionId,
}: {
  rows: readonly McpTaskRow[]
  api: McpTaskStopApi | undefined
  sessionId: string
}) {
  const now = useNow(true)
  const [states, setStates] = useState(() => new Map<string, EMcpTaskStop>())
  const handleStop = (taskId: string) => {
    if (api === undefined) return
    const advance = (step: McpTaskStopStep) => {
      setStates((previous) => {
        const state = previous.get(taskId) ?? EMcpTaskStop.Idle
        return new Map(previous).set(taskId, nextMcpTaskStop({ state, step }))
      })
    }
    advance('press')
    stopMcpTask({ sessionId, taskId, api }).then(
      () => advance('answered'),
      () => advance('failed'),
    )
  }
  return (
    <section data-session-mcp-tasks aria-label="MCP tasks" className="flex flex-col">
      <SectionHead title="MCP tasks" count={rows.length} />
      <FoldedRows
        rows={rows}
        rowKey={(row) => row.id}
        render={(task) => (
          <div className="max-md:min-h-11">
            <TaskRow
              task={task}
              now={now}
              state={states.get(task.id) ?? EMcpTaskStop.Idle}
              onStop={api === undefined ? undefined : () => handleStop(task.id)}
            />
          </div>
        )}
      />
    </section>
  )
}

export function SessionMcpTasksSection({ api = sessionsApi }: { api?: McpTaskStopApi }) {
  const { sessionId, view, readOnly } = useSessionPaneValue()
  return (
    <Reveal open={view.mcpTaskRows.length > 0} section>
      <TaskList
        key={sessionId}
        sessionId={sessionId}
        rows={view.mcpTaskRows}
        api={readOnly ? undefined : api}
      />
    </Reveal>
  )
}
