import { ESessionStatus } from '@dltech/atlas-core'
import {
  type SessionMcpTask,
  type SessionStatusOutput,
  type SessionViewOutput,
  STREAM_MCP_TASK_LINK_VERSION,
  STREAM_MCP_TASK_LINKS_VERSION,
  STREAM_MCP_TASKS_VERSION,
  STREAM_SESSION_VIEW_VERSION,
  type StreamServerMessage,
} from '@dltech/atlas-protocol'

type ViewFrame = Extract<StreamServerMessage, { type: 'view' }>

const legacyStatusOf = (status: SessionStatusOutput): SessionStatusOutput =>
  status.state === ESessionStatus.StartFailed ? { ...status, state: ESessionStatus.Failed } : status

const oneLinkOf = ({ links = [], ...task }: SessionMcpTask): SessionMcpTask => {
  const link = links.find((held) => !held.opened) ?? links[0]
  return link === undefined ? task : { ...task, link }
}

const linksInWordsOf = ({ links, ...task }: SessionMcpTask): SessionMcpTask => {
  if (links === undefined) return task
  const words = links.map(({ message, url }) =>
    message.includes(url) ? message : `${message} ${url}`.trim(),
  )
  return { ...task, statusMessage: words.join('\n') }
}

const readableViewOf = (args: {
  protocolVersion: number
  view: SessionViewOutput
}): SessionViewOutput => {
  if (args.protocolVersion >= STREAM_MCP_TASK_LINKS_VERSION) return args.view
  const { mcpTasks, ...view } = args.view
  if (args.protocolVersion < STREAM_MCP_TASKS_VERSION || mcpTasks === undefined) return view
  const readable = args.protocolVersion >= STREAM_MCP_TASK_LINK_VERSION ? oneLinkOf : linksInWordsOf
  return { ...view, mcpTasks: mcpTasks.map(readable) }
}

export const viewFrameOf = (args: {
  id: string
  protocolVersion: number
  view: SessionViewOutput
}): ViewFrame => {
  const { id, view } = args
  if (args.protocolVersion >= STREAM_SESSION_VIEW_VERSION) {
    return { type: 'view', id, name: 'session', at: view.at, value: readableViewOf(args) }
  }
  return { type: 'view', id, name: 'status', at: view.at, value: legacyStatusOf(view.status) }
}
