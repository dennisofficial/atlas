import React from 'react'

import { mcpTaskStopViewOf } from '@dltech/atlas-client/session'

import { useClickRegion } from '../../hooks/use-click-region'
import { elapsedOfTask, type McpTaskView } from '../../mcp-tasks-model'
import { formatElapsed, glyph, theme } from '../../theme'
import type { Span } from '../spans'
import { truncateCells } from './cells'
import { Row, Section } from './row'

const MARK_INDENT = '  '

const valueFor = (args: { view: McpTaskView; now: number }): readonly Span[] => {
  const stop = mcpTaskStopViewOf(args.view.stop)
  const elapsed = elapsedOfTask({ row: args.view.row, now: args.now })
  const reading = elapsed === null ? [] : [{ text: `${formatElapsed(elapsed)}  `, fg: theme.hint }]
  return [...reading, { text: stop.label, fg: stop.busy ? theme.rule : theme.hint }]
}

const noteFor = (view: McpTaskView): { text: string; fg: string } | null => {
  const stop = mcpTaskStopViewOf(view.stop)
  if (stop.note !== undefined) return { text: stop.note, fg: theme.warn }
  const message = view.row.statusMessage
  return message === undefined || message === '' ? null : { text: message, fg: theme.dim }
}

function McpTaskLine(props: {
  view: McpTaskView
  now: number
  cells: number
  onStop?: ((taskId: string) => void) | undefined
}): React.ReactNode {
  const { view } = props
  const stop = mcpTaskStopViewOf(view.stop)
  const click = useClickRegion(
    props.onStop === undefined || !stop.repeat ? undefined : () => props.onStop?.(view.row.id),
  )
  const note = noteFor(view)

  return (
    <box flexDirection="column" flexShrink={0}>
      <box
        flexShrink={0}
        {...(click.wash.bg === undefined ? {} : { backgroundColor: click.wash.bg })}
        {...click.handlers}
      >
        <Row
          label={`${view.row.server} ${view.row.tool}`}
          labelFg={theme.hover}
          cells={props.cells}
          mark={{ text: glyph.active, fg: theme.ok }}
          value={valueFor({ view, now: props.now })}
        />
      </box>
      {note === null ? null : (
        <text fg={note.fg} wrapMode="none">
          {truncateCells({ text: `${MARK_INDENT}${note.text}`, cells: props.cells })}
        </text>
      )}
    </box>
  )
}

export function McpTasksSection(props: {
  rows: readonly McpTaskView[]
  now: number
  cells: number
  onStop?: ((taskId: string) => void) | undefined
}): React.ReactNode {
  if (props.rows.length === 0) return null

  return (
    <Section label="MCP tasks" count={`${props.rows.length}`}>
      {props.rows.map((view) => (
        <McpTaskLine
          key={view.row.id}
          view={view}
          now={props.now}
          cells={props.cells}
          onStop={props.onStop}
        />
      ))}
    </Section>
  )
}
