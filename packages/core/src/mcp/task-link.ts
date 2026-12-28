import { z } from 'zod'

import { ESessionStatus, type SessionStatus } from '../record/views/status-types'
import { EMcpTaskStatus } from './task-status'

export enum EMcpTaskLinkAction {
  Accept = 'accept',
  Decline = 'decline',
}

export const MCP_TASK_LINK_MESSAGE_LIMIT = 2_000

export const mcpTaskLinkSchema = z.object({
  key: z.string(),
  url: z.string(),
  message: z.string(),
})

export type McpTaskLink = z.infer<typeof mcpTaskLinkSchema>

export const mcpTaskLinkAnswerSchema = z.object({
  key: z.string(),
  action: z.enum(EMcpTaskLinkAction),
  sent: z.boolean(),
})

export type McpTaskLinkAnswer = z.infer<typeof mcpTaskLinkAnswerSchema>

const linkRequestsSchema = z.record(
  z.string(),
  z.object({
    method: z.literal('elicitation/create'),
    params: z.object({ mode: z.literal('url'), url: z.string(), message: z.string() }),
  }),
)

const safeUrlOf = (raw: string): string | undefined => {
  if (!URL.canParse(raw)) return undefined
  const url = new URL(raw)
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') return undefined
  return url.href
}

export const mcpTaskLinkOf = (inputRequests: unknown): McpTaskLink | undefined => {
  const parsed = linkRequestsSchema.safeParse(inputRequests)
  if (!parsed.success) return undefined
  const [asked, ...others] = Object.entries(parsed.data)
  if (asked === undefined || others.length > 0) return undefined
  const [key, { params }] = asked
  const url = safeUrlOf(params.url)
  if (url === undefined) return undefined
  return { key, url, message: params.message.slice(0, MCP_TASK_LINK_MESSAGE_LIMIT) }
}

export const mcpTaskLinkAnswerOf = (args: {
  link: McpTaskLink | null
  answer: McpTaskLinkAnswer | null
}): McpTaskLinkAnswer | undefined =>
  args.link !== null && args.answer?.key === args.link.key ? args.answer : undefined

export const openMcpTaskLinkOf = (args: {
  status: EMcpTaskStatus
  link: McpTaskLink | null
  answer: McpTaskLinkAnswer | null
}): McpTaskLink | undefined => {
  if (args.status !== EMcpTaskStatus.InputRequired || args.link === null) return undefined
  return mcpTaskLinkAnswerOf(args)?.action === EMcpTaskLinkAction.Decline ? undefined : args.link
}

const QUIET_STATUSES: readonly ESessionStatus[] = [
  ESessionStatus.Idle,
  ESessionStatus.WaitingForBackground,
]

export const statusWithOpenLink = <S extends SessionStatus>(args: {
  status: S
  openLink: boolean
}): S =>
  args.openLink && QUIET_STATUSES.includes(args.status.state)
    ? { ...args.status, state: ESessionStatus.WaitingForOperator }
    : args.status
