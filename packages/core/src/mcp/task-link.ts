import { z } from 'zod'

import { ESessionStatus, type SessionStatus } from '../record/views/status-types'
import { EMcpTaskStatus } from './task-status'

export enum EMcpTaskLinkAction {
  Accept = 'accept',
  Decline = 'decline',
}

export const MCP_TASK_LINK_MESSAGE_LIMIT = 2_000

export const MCP_TASK_LINKS_LIMIT = 16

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

export const mcpTaskLinksOf = (inputRequests: unknown): McpTaskLink[] | undefined => {
  const parsed = linkRequestsSchema.safeParse(inputRequests)
  if (!parsed.success) return undefined
  const asked = Object.entries(parsed.data)
  if (asked.length === 0 || asked.length > MCP_TASK_LINKS_LIMIT) return undefined
  const links = asked.flatMap(([key, { params }]) => {
    const url = safeUrlOf(params.url)
    if (url === undefined) return []
    return [{ key, url, message: params.message.slice(0, MCP_TASK_LINK_MESSAGE_LIMIT) }]
  })
  return links.length === asked.length ? links : undefined
}

export const mcpTaskLinkAnswerOf = (args: {
  key: string
  answers: readonly McpTaskLinkAnswer[]
}): McpTaskLinkAnswer | undefined => args.answers.find((answer) => answer.key === args.key)

export const sentMcpTaskLinkAnswersOf = (args: {
  answers: readonly McpTaskLinkAnswer[]
  keys: readonly string[]
}): McpTaskLinkAnswer[] =>
  args.answers.map((answer) =>
    args.keys.includes(answer.key) ? { ...answer, sent: true } : answer,
  )

export const openMcpTaskLinksOf = (args: {
  status: EMcpTaskStatus
  links: readonly McpTaskLink[]
  linkAnswers: readonly McpTaskLinkAnswer[]
}): McpTaskLink[] => {
  if (args.status !== EMcpTaskStatus.InputRequired) return []
  return args.links.filter(
    ({ key }) =>
      mcpTaskLinkAnswerOf({ key, answers: args.linkAnswers })?.action !==
      EMcpTaskLinkAction.Decline,
  )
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
