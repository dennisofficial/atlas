import type { RestoreChatOptions } from './vercel/chat-types'
import type { StreamedUserMessage, UserMessagePart } from './vercel/user-messages'

/** How the policy left one field: a safe summary, or nothing at all. */
export type EventPolicyField = 'summary' | 'withheld'

/**
 * The marker a transformed event carries, so a reader shows it unchanged. `part` is the approved
 * user-message replacement, and it is the only thing that stands in for the withheld text.
 */
export type EventPolicyMark = {
  input?: EventPolicyField | undefined
  result?: EventPolicyField | undefined
  userMessage?: EventPolicyField | undefined
  text?: EventPolicyField | undefined
  part?: UserMessagePart | undefined
}

/** What may leave the process. Unset fields use the defaults of the matching reader option. */
export type EventPolicy = {
  includeToolInputs?: RestoreChatOptions['includeToolInputs']
  includeToolResults?: RestoreChatOptions['includeToolResults']
  includeReasoning?: boolean | undefined
  includeUserMessages?:
    | boolean
    | ((message: StreamedUserMessage) => UserMessagePart | undefined)
    | undefined
  includeErrorText?: boolean | undefined
  /** Include assistant text, text deltas and the prose fields that restate them. Default `true`. */
  includeAssistantText?: boolean | undefined
  /** Include file paths, cwd, roots, log paths, branch and remote names, and service URLs. Default `true`. */
  includePaths?: boolean | undefined
}

/** The neutral text that replaces error and failure messages when `includeErrorText` is false. */
export const WITHHELD_ERROR_TEXT = 'The failure was withheld.'

const fieldOf = (value: unknown): EventPolicyField | undefined =>
  value === 'summary' || value === 'withheld' ? value : undefined

/** The mark a transformed event carries, or `undefined` when it is raw. */
export const eventPolicyMarkOf = (item: unknown): EventPolicyMark | undefined => {
  if (typeof item !== 'object' || item === null) return undefined
  const mark = (item as { policy?: unknown }).policy
  if (typeof mark !== 'object' || mark === null) return undefined
  const input = fieldOf((mark as { input?: unknown }).input)
  const result = fieldOf((mark as { result?: unknown }).result)
  const userMessage = fieldOf((mark as { userMessage?: unknown }).userMessage)
  const text = fieldOf((mark as { text?: unknown }).text)
  if (
    input === undefined &&
    result === undefined &&
    userMessage === undefined &&
    text === undefined
  )
    return undefined
  const part = (mark as { part?: unknown }).part
  return {
    ...(input === undefined ? {} : { input }),
    ...(result === undefined ? {} : { result }),
    ...(userMessage === undefined ? {} : { userMessage }),
    ...(text === undefined ? {} : { text }),
    ...(userMessage !== 'summary' || part === undefined ? {} : { part: part as UserMessagePart }),
  }
}
