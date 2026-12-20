import { redactValue, type Redact } from '../redact'
import type { RestoreChatOptions, RestoredToolResult } from './chat-types'
import type { EventPolicyField } from '../event-policy-types'
import { redactedText } from './redacted-text'

export const FAILED_TOOL_TEXT = 'The tool call failed.'

export const shownOutputOf = (args: {
  policy: RestoreChatOptions['includeToolResults']
  callId: string
  toolName: string
  output: unknown
  modelText?: string | undefined
  redact: Redact
  mark?: EventPolicyField | undefined
}): { shown: false } | { shown: true; output: unknown } => {
  if (args.mark === 'withheld') return { shown: false }
  if (args.mark === 'summary')
    return {
      shown: true,
      output: redactValue({
        redact: args.redact,
        value: args.output,
        kind: 'tool-output',
        toolName: args.toolName,
      }),
    }
  const policy = args.policy
  if (policy === undefined || policy === false) return { shown: false }
  const row: RestoredToolResult = {
    callId: args.callId,
    toolName: args.toolName,
    output: args.output,
    ...(args.modelText === undefined ? {} : { modelText: args.modelText }),
  }
  const value = policy === true ? (args.output ?? args.modelText ?? null) : policy(row)
  if (value === undefined) return { shown: false }
  return {
    shown: true,
    output: redactValue({
      redact: args.redact,
      value,
      kind: 'tool-output',
      toolName: args.toolName,
    }),
  }
}

export const shownErrorOf = (args: {
  policy: RestoreChatOptions['includeToolResults']
  callId: string
  toolName: string
  error: string
  redact: Redact
  mark?: EventPolicyField | undefined
}): string => {
  if (args.mark === 'withheld') return FAILED_TOOL_TEXT
  if (args.mark === 'summary')
    return redactedText({ redact: args.redact, kind: 'text', text: args.error })
  const policy = args.policy
  if (policy === undefined || policy === false) return FAILED_TOOL_TEXT
  const shown =
    policy === true
      ? args.error
      : policy({ callId: args.callId, toolName: args.toolName, output: undefined })
  return typeof shown === 'string'
    ? redactedText({ redact: args.redact, kind: 'text', text: shown })
    : FAILED_TOOL_TEXT
}
