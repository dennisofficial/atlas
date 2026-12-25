import { clipCodePoints, mcpServerTitleOf } from '@dltech/atlas-core'

import { ECallState, settled, type ToolCall } from './tool-runs'
import { BROWSER_TOOL, callKindOf, ECallKind } from './tools/call-kind'
import { classify } from './tools/classify'
import { mcpToolOf } from './tools/mcp'
import { hostOf, inputOf, outputOf, relativise, str } from './tools/reading'

export enum EWorkAction {
  Edit = 'edit',
  Command = 'command',
  Read = 'read',
  Search = 'search',
  WebSearch = 'web-search',
  WebPage = 'web-page',
  Browser = 'browser',
  Other = 'other',
}

export type WorkCall = {
  action: EWorkAction
  path: string | null
  running: boolean
  waiting?: boolean | undefined
  failed: boolean
  live: string
}

const LIVE_LIMIT = 48
const WAITING_LIVE = 'Waiting for an earlier call'
const BROWSER_COMMAND = /^\s*(?:cd\s+\S+\s*&&\s*)?agent-browser\b/
const LEADING_CD = /^\s*cd\s+\S+\s*&&\s*/

const OTHER_LIVE: Record<string, string> = {
  advisor: 'Asking the advisor',
  task_write: 'Updating the plan',
  skill: 'Loading a skill',
  agent_spawn: 'Starting a sub-agent',
  spawn_teammate: 'Starting a teammate',
  send_message: 'Sending a message',
  memory: 'Using memory',
  image_generate: 'Making an image',
}

const clipped = (text: string): string => clipCodePoints({ text, limit: LIVE_LIMIT })

const fileNameOf = (path: string): string => path.split('/').filter(Boolean).at(-1) ?? path

const commandOf = (call: ToolCall): string => str(inputOf(call).command) ?? ''

const shownCommandOf = (call: ToolCall): string => {
  const first = commandOf(call).replace(LEADING_CD, '').split('\n')[0]?.trim() ?? ''
  return first.length === 0 ? 'a command' : clipped(first)
}

function actionOf(call: ToolCall): EWorkAction {
  if (call.name === BROWSER_TOOL) return EWorkAction.Browser
  if (call.name === 'web_search') return EWorkAction.WebSearch
  if (call.name === 'web_fetch') return EWorkAction.WebPage
  const kind = callKindOf(call.name)
  if (kind === ECallKind.Shell) {
    return BROWSER_COMMAND.test(commandOf(call)) ? EWorkAction.Browser : EWorkAction.Command
  }
  if (kind === ECallKind.Edit) return EWorkAction.Edit
  if (kind === ECallKind.Read) return EWorkAction.Read
  if (kind === ECallKind.Search) return EWorkAction.Search
  return EWorkAction.Other
}

const pathOf = (args: { call: ToolCall; cwd: string }): string | null => {
  const input = inputOf(args.call)
  const path = str(input.path) ?? str(input.file_path) ?? str(input.filePath)
  return path === undefined ? null : relativise(path, args.cwd)
}

function otherLiveOf(call: ToolCall): string {
  const mcp = mcpToolOf(call.name)
  if (mcp !== null) return `Using ${mcpServerTitleOf(mcp.server)}`
  return OTHER_LIVE[call.name] ?? `Using ${call.name}`
}

function liveOf(args: { call: ToolCall; action: EWorkAction; path: string | null }): string {
  const { call, path } = args
  const file = path === null ? 'a file' : fileNameOf(path)
  const input = inputOf(call)
  switch (args.action) {
    case EWorkAction.Command:
      return `Running ${shownCommandOf(call)}`
    case EWorkAction.Browser:
      return 'Using the browser'
    case EWorkAction.Read:
      return `Reading ${file}`
    case EWorkAction.Edit:
      return call.name === 'write' ? `Writing ${file}` : `Editing ${file}`
    case EWorkAction.Search: {
      const pattern = str(input.pattern)
      return pattern === undefined ? 'Searching the code' : `Searching for ${clipped(pattern)}`
    }
    case EWorkAction.WebSearch: {
      const query = str(input.query)
      return query === undefined ? 'Searching the web' : `Searching the web for ${clipped(query)}`
    }
    case EWorkAction.WebPage: {
      const url = str(outputOf(call).finalUrl) ?? str(input.url)
      return url === undefined ? 'Reading a web page' : `Reading ${clipped(hostOf(url))}`
    }
    case EWorkAction.Other:
      return otherLiveOf(call)
  }
}

const failedOf = (args: { call: ToolCall; cwd: string }): boolean => {
  if (args.call.state === ECallState.Failed) return true
  if (args.call.state !== ECallState.Ok) return false
  return classify(args).failed
}

export function workCallOf(args: { call: ToolCall; cwd: string }): WorkCall {
  const { call } = args
  const cwd = call.cwd || args.cwd
  const action = actionOf(call)
  const path = pathOf({ call, cwd })
  return {
    action,
    path,
    running: !settled(call),
    ...(call.waiting === true ? { waiting: true } : {}),
    failed: failedOf({ call, cwd }),
    live: call.waiting === true ? WAITING_LIVE : liveOf({ call, action, path }),
  }
}
