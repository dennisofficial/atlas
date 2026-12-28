import type { EventOfType } from '../../events/envelope'
import { systemNotice, untrustedEnvelope } from '../../context/envelope'
import { elapsedPhrase } from '../../shells/elapsed'
const OUTCOME_PHRASE: Readonly<Record<string, string>> = {
  completed: 'completed',
  failed: 'failed',
  cancelled: 'was cancelled by the server',
  stopped: 'was stopped by the operator',
  unknown: 'has an unknown outcome',
}

const NOT_REPORTED = 'The server sent no result with it.'

const durationMsOf = (event: EventOfType<'mcp-task-ended'>): number => {
  const started = Date.parse(event.startedAt)
  const ended = Date.parse(event.at)
  return Number.isFinite(started) && Number.isFinite(ended) ? Math.max(0, ended - started) : 0
}

export const mcpTaskEndedContent = (event: EventOfType<'mcp-task-ended'>): string =>
  `The '${event.server}' MCP task for '${event.tool}' ${OUTCOME_PHRASE[event.outcome] ?? event.outcome} after ${elapsedPhrase(durationMsOf(event))}. Its result follows.`

const resultOf = (event: EventOfType<'mcp-task-ended'>): string =>
  event.text.trim() === '' ? NOT_REPORTED : event.text

export const mcpTaskEndedBlock = (event: EventOfType<'mcp-task-ended'>): string =>
  [
    systemNotice({ kind: 'mcp-task-ended', content: mcpTaskEndedContent(event) }),
    untrustedEnvelope({ source: `mcp:${event.server}`, body: resultOf(event) }),
  ].join('\n\n')
