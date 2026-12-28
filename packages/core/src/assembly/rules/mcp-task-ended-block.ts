import type { EventOfType } from '../../events/envelope'
import { systemNotice, untrustedEnvelope } from '../../context/envelope'
import { elapsedPhrase } from '../../shells/elapsed'
import { EMcpTaskEndReason, EMcpTaskOutcome } from '../../mcp/task'

const STOPPED =
  'The operator stopped this task deliberately. Nothing is wrong. Do not restart it and do not redo the work unless the operator asks.'

const UNKNOWN =
  'Atlas can no longer tell what this task did. Find out what it changed before you call the tool again.'

const durationMsOf = (event: EventOfType<'mcp-task-ended'>): number => {
  const started = Date.parse(event.startedAt)
  const ended = Date.parse(event.at)
  return Number.isFinite(started) && Number.isFinite(ended) ? Math.max(0, ended - started) : 0
}

const leadOf = (event: EventOfType<'mcp-task-ended'>): string =>
  `The '${event.server}' MCP task for '${event.tool}'`

const words = (args: {
  event: EventOfType<'mcp-task-ended'>
  phase: string
  leadIn: string
}): string =>
  `${leadOf(args.event)} ${args.phase} after ${elapsedPhrase(durationMsOf(args.event))}. ${args.leadIn}`

export const mcpTaskEndedContent = (event: EventOfType<'mcp-task-ended'>): string => {
  const hasText = event.text.trim() !== ''
  if (event.outcome === EMcpTaskOutcome.Stopped)
    return `${leadOf(event)} was stopped by the operator after ${elapsedPhrase(durationMsOf(event))}. ${STOPPED}`
  if (event.outcome === EMcpTaskOutcome.Unknown) {
    if (event.reason === EMcpTaskEndReason.Expired)
      return `${leadOf(event)} stayed open for 7 days, so Atlas stopped following it. ${UNKNOWN}`
    if (event.reason === EMcpTaskEndReason.ServerGone)
      return `The MCP server that owned this task (${event.server}) was removed, turned off or moved to another URL, so Atlas stopped following it. ${UNKNOWN}`
    return `${leadOf(event)} is no longer known to the server, so Atlas stopped following it. ${UNKNOWN}`
  }
  if (event.reason === EMcpTaskEndReason.InputRequired)
    return words({
      event,
      phase: 'needs an answer Atlas cannot give, so it cannot finish',
      leadIn: 'Atlas asked the server to cancel it. The server asked:',
    })
  if (event.outcome === EMcpTaskOutcome.Cancelled)
    return words({
      event,
      phase: 'was cancelled by the server',
      leadIn: hasText ? 'The server gave this reason:' : 'The server gave no reason.',
    })
  if (event.outcome === EMcpTaskOutcome.Failed)
    return words({
      event,
      phase: 'failed',
      leadIn: hasText ? 'The server reported:' : 'The server reported no detail.',
    })
  return words({
    event,
    phase: 'completed',
    leadIn: hasText ? 'Its result follows.' : 'The server sent no result with it.',
  })
}

export const mcpTaskEndedBlock = (event: EventOfType<'mcp-task-ended'>): string => {
  const notice = systemNotice({ kind: 'mcp-task-ended', content: mcpTaskEndedContent(event) })
  const text = event.text.trim()
  if (text === '') return notice
  return [notice, untrustedEnvelope({ source: `mcp:${event.server}`, body: text })].join('\n\n')
}
