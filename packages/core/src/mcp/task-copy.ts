import { EMcpTaskStatus, type McpTaskAnswer } from './task'

const quoteOf = (value: unknown): string => {
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  return text === undefined ? 'no detail given' : text
}

export const mcpTaskServerTextOf = (args: {
  answer: McpTaskAnswer | undefined
  resultText?: string | undefined
}): string => {
  const answer = args.answer
  if (answer === undefined) return (args.resultText ?? '').trim()
  switch (answer.status) {
    case EMcpTaskStatus.Completed:
      return (args.resultText ?? '').trim()
    case EMcpTaskStatus.Failed:
      return (answer.error?.message ?? answer.statusMessage ?? '').trim()
    case EMcpTaskStatus.Cancelled:
      return (answer.statusMessage ?? '').trim()
    case EMcpTaskStatus.InputRequired:
      return quoteOf(answer.inputRequests ?? answer.statusMessage ?? 'no question given')
    case EMcpTaskStatus.Working:
      return (answer.statusMessage ?? '').trim()
  }
}
