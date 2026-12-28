import { EMcpTaskOutcome, mcpServerTitleOf } from '@dltech/atlas-core'

export enum EMcpTaskEndingTone {
  Ok = 'ok',
  Failed = 'failed',
  Quiet = 'quiet',
  Attention = 'attention',
}

export type McpTaskEnding = {
  server: string
  tool: string
  outcome: string
}

export const mcpTaskEndedLine = (ending: McpTaskEnding): string => {
  const server = mcpServerTitleOf(ending.server)
  switch (ending.outcome) {
    case EMcpTaskOutcome.Completed:
      return `${server} finished ${ending.tool}`
    case EMcpTaskOutcome.Failed:
      return `${server}: ${ending.tool} failed`
    case EMcpTaskOutcome.Cancelled:
      return `${server} canceled ${ending.tool}`
    case EMcpTaskOutcome.Stopped:
      return `You stopped tracking ${ending.tool} on ${server}`
    default:
      return `Atlas lost track of ${ending.tool} on ${server}`
  }
}

export const mcpTaskEndingToneOf = (outcome: string): EMcpTaskEndingTone => {
  switch (outcome) {
    case EMcpTaskOutcome.Completed:
      return EMcpTaskEndingTone.Ok
    case EMcpTaskOutcome.Failed:
      return EMcpTaskEndingTone.Failed
    case EMcpTaskOutcome.Cancelled:
    case EMcpTaskOutcome.Stopped:
      return EMcpTaskEndingTone.Quiet
    default:
      return EMcpTaskEndingTone.Attention
  }
}

export const mcpTaskEndingFailed = (outcome: string): boolean => outcome === EMcpTaskOutcome.Failed

export const mcpTaskEndingOpens = (text: string): boolean => text.trimEnd().length > 0
