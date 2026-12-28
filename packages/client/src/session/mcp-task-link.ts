import { EMcpTaskLinkAction, mcpServerTitleOf } from '@dltech/atlas-core'
import type {
  SessionAnswerMcpTaskInput,
  SessionAnswerMcpTaskOutput,
  SessionMcpTask,
} from '@dltech/atlas-protocol'

export type McpTaskLinkCard = {
  taskId: string
  key: string
  server: string
  tool: string
  message: string
  url: string
  host: string
  opened: boolean
}

export type McpTaskLinkApi = {
  answerMcpTask(input: SessionAnswerMcpTaskInput): Promise<SessionAnswerMcpTaskOutput>
}

export enum EMcpTaskLinkStep {
  Idle = 'idle',
  Declining = 'declining',
  Declined = 'declined',
  DeclineFailed = 'decline-failed',
  OpenFailed = 'open-failed',
  BrowserFailed = 'browser-failed',
}

export type McpTaskLinkView = {
  title: string
  openLabel: string
  declineLabel: string
  note: string
  error: string | undefined
  busy: boolean
}

export const MCP_TASK_LINK_UNOPENED = 'The page opens in your browser. The agent never sees it.'

export const MCP_TASK_LINK_OPENED = 'Answer on the page. The agent continues by itself.'

export const MCP_TASK_LINK_LOOKALIKE =
  'Check this address with care. It uses special characters that can imitate another site.'

export const MCP_TASK_LINK_DECLINING = 'Declining…'

export const MCP_TASK_LINK_DECLINE_FAILED = "Couldn't decline. Try again."

export const MCP_TASK_LINK_OPEN_FAILED =
  "Couldn't tell the server that you opened the page. Open it again."

export const MCP_TASK_LINK_BROWSER_FAILED =
  "Couldn't open the page. Try again, or copy the address."

const ERROR_OF_STEP: Partial<Record<EMcpTaskLinkStep, string>> = {
  [EMcpTaskLinkStep.DeclineFailed]: MCP_TASK_LINK_DECLINE_FAILED,
  [EMcpTaskLinkStep.OpenFailed]: MCP_TASK_LINK_OPEN_FAILED,
  [EMcpTaskLinkStep.BrowserFailed]: MCP_TASK_LINK_BROWSER_FAILED,
}

const canImitate = (host: string): boolean =>
  host.split('.').some((label) => label.startsWith('xn--'))

const noteOf = (card: McpTaskLinkCard): string => {
  if (card.opened) return MCP_TASK_LINK_OPENED
  return canImitate(card.host) ? MCP_TASK_LINK_LOOKALIKE : MCP_TASK_LINK_UNOPENED
}

export const mcpTaskLinkCardsOf = (
  tasks: readonly SessionMcpTask[] | undefined,
): readonly McpTaskLinkCard[] =>
  [...(tasks ?? [])]
    .sort((left, right) => left.startedAt.localeCompare(right.startedAt))
    .flatMap((task) =>
      task.link === undefined
        ? []
        : [
            {
              taskId: task.id,
              server: mcpServerTitleOf(task.server),
              tool: task.tool,
              ...task.link,
            },
          ],
    )

export const mcpTaskLinkCardKeyOf = (card: McpTaskLinkCard): string => `${card.taskId}:${card.key}`

export const mcpTaskLinkViewOf = (args: {
  card: McpTaskLinkCard
  step: EMcpTaskLinkStep
}): McpTaskLinkView => {
  const busy = args.step === EMcpTaskLinkStep.Declining || args.step === EMcpTaskLinkStep.Declined
  return {
    title: `${args.card.server} needs you to open a page`,
    openLabel: args.card.opened ? 'Open again' : 'Open page',
    declineLabel: busy ? MCP_TASK_LINK_DECLINING : 'Decline',
    note: noteOf(args.card),
    error: ERROR_OF_STEP[args.step],
    busy,
  }
}

export const answerMcpTaskLink = async (args: {
  api: McpTaskLinkApi
  sessionId: string
  card: McpTaskLinkCard
  action: EMcpTaskLinkAction
}): Promise<EMcpTaskLinkStep> => {
  const declines = args.action === EMcpTaskLinkAction.Decline
  try {
    await args.api.answerMcpTask({
      sessionId: args.sessionId,
      taskId: args.card.taskId,
      key: args.card.key,
      action: args.action,
    })
    return declines ? EMcpTaskLinkStep.Declined : EMcpTaskLinkStep.Idle
  } catch {
    return declines ? EMcpTaskLinkStep.DeclineFailed : EMcpTaskLinkStep.OpenFailed
  }
}
