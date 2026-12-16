'use client'

import {
  getToolName,
  isToolUIPart,
  type DynamicToolUIPart,
  type ToolUIPart,
  type UIMessage,
} from 'ai'

const toolLine = (part: ToolUIPart | DynamicToolUIPart): string => {
  const name = getToolName(part)
  if (part.state === 'output-available')
    return `${name}: ${typeof part.output === 'string' ? part.output : JSON.stringify(part.output)}`
  if (part.state === 'output-denied') return `${name} was denied.`
  if (part.state === 'output-error') return `${name} failed: ${part.errorText}`
  if (part.state === 'approval-responded') return `${name} has an answer. The planner continues.`
  return `${name} is being prepared…`
}

export function Message({
  message,
  onDecision,
}: {
  message: UIMessage
  onDecision: (args: { approvalId: string; approved: boolean }) => void
}) {
  return (
    <article style={{ marginBottom: '1rem' }}>
      <strong>{message.role === 'user' ? 'You' : 'Planner'}</strong>
      {message.parts.map((part, index) => {
        if (part.type === 'text') {
          return (
            <p key={index} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {part.text}
            </p>
          )
        }
        if (!isToolUIPart(part)) return null
        if (part.state !== 'approval-requested') {
          return (
            <p key={part.toolCallId} style={{ overflowWrap: 'anywhere' }}>
              {toolLine(part)}
            </p>
          )
        }
        return (
          <section
            key={part.toolCallId}
            style={{ border: '1px solid #cfcfcf', borderRadius: 8, padding: 12 }}
          >
            <p>
              <strong>{getToolName(part)}</strong> waits for your decision.
            </p>
            <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {JSON.stringify(part.input, null, 2)}
            </pre>
            <button
              type="button"
              onClick={() => onDecision({ approvalId: part.approval.id, approved: true })}
            >
              Approve
            </button>{' '}
            <button
              type="button"
              onClick={() => onDecision({ approvalId: part.approval.id, approved: false })}
            >
              Deny
            </button>
          </section>
        )
      })}
    </article>
  )
}
