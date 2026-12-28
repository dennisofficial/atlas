import { EMcpTaskEndReason, EMcpTaskOutcome, type McpTaskAnswer } from './task'

const STOPPED =
  'The operator stopped this MCP task deliberately. Nothing is wrong. Do not restart it and do not redo the work unless the operator asks.'

const UNKNOWN =
  'Atlas can no longer tell what this MCP task did. Find out what it changed before you call the tool again.'

const EXPIRED = `This MCP task stayed open for 7 days, so Atlas stopped following it. ${UNKNOWN}`

const SERVER_GONE =
  'The MCP server that owns this task was removed or its URL changed, so Atlas stopped following it. Find out what the task did before you call the tool again.'

const quote = (value: unknown): string => {
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  return text === undefined ? 'no detail given' : text
}

const inputRequired = (answer: McpTaskAnswer): string =>
  `The MCP server needs an answer Atlas cannot give, so this task cannot finish. Its question: ${quote(answer.inputRequests ?? answer.statusMessage ?? 'no question given')}. Atlas asked the server to cancel the task.`

export const mcpTaskEndingTextOf = (args: {
  outcome: EMcpTaskOutcome
  reason: EMcpTaskEndReason | undefined
  server: string
  answer: McpTaskAnswer | undefined
  resultText: string | undefined
  resultFailed?: boolean | undefined
}): string => {
  const answer = args.answer
  if (args.outcome === EMcpTaskOutcome.Stopped) return STOPPED
  if (args.reason === EMcpTaskEndReason.InputRequired && answer !== undefined)
    return inputRequired(answer)
  if (args.outcome === EMcpTaskOutcome.Unknown) {
    if (args.reason === EMcpTaskEndReason.Expired) return EXPIRED
    if (args.reason === EMcpTaskEndReason.ServerGone) return SERVER_GONE
    return UNKNOWN
  }
  if (args.outcome === EMcpTaskOutcome.Cancelled)
    return `The '${args.server}' MCP server cancelled this task${answer?.statusMessage === undefined ? '.' : `: ${answer.statusMessage}`}`
  if (args.outcome === EMcpTaskOutcome.Failed)
    return `The '${args.server}' MCP server reported that this task failed${answer?.error === undefined ? '.' : `: ${answer.error.message}`}`
  if (args.resultFailed === true)
    return `The '${args.server}' MCP server reported that this task failed: ${args.resultText ?? ''}`
  return args.resultText ?? ''
}
