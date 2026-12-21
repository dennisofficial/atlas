import { agentDisplayName, EAgentStatus } from '@dltech/atlas-core'

import { ECallState, type ToolCall } from '../tool-runs'
import { EDetail, EToolClass, type Classification } from './kinds'
import { count, detailOf, inputOf, outputOf, plural, records, str } from './reading'

const AGENT_LINE: Record<string, (named: string) => string> = {
  agent_spawn: (named) => `Spawned ${named}`,
  agent_say: (named) => `Messaged ${named}`,
  agent_resume: (named) => `Resumed ${named}`,
  agent_stop: (named) => `Stopped ${named}`,
}

type SessionAction = {
  named: (name: string) => string
  unnamed: (call: ToolCall) => string
  note: (call: ToolCall) => string
  titlesFromInput: boolean
}

const unnamedRecipientOf = (call: ToolCall): string =>
  (str(outputOf(call).to) ?? str(inputOf(call).to)) === 'parent'
    ? 'the parent'
    : 'an unnamed agent or session'

const SESSION_ACTION: Record<string, SessionAction> = {
  archive_session: {
    named: (name) => `Archived "${name}"`,
    unnamed: () => 'Archived an unnamed session',
    note: (call) => (outputOf(call).already === true ? 'already archived' : 'done'),
    titlesFromInput: false,
  },
  send_message: {
    named: (name) => `Messaged "${name}"`,
    unnamed: (call) => `Messaged ${unnamedRecipientOf(call)}`,
    note: (call) => (outputOf(call).queued === true ? 'queued' : 'running'),
    titlesFromInput: false,
  },
  spawn_session: {
    named: (name) => `Started "${name}"`,
    unnamed: () => 'Started an unnamed session',
    note: () => 'running',
    titlesFromInput: true,
  },
  spawn_teammate: {
    named: (name) => `Started teammate "${name}"`,
    unnamed: () => 'Started an unnamed teammate',
    note: () => 'running',
    titlesFromInput: true,
  },
}

const STOP_NOTE: Record<EAgentStatus, string> = {
  [EAgentStatus.Running]: 'stopping',
  [EAgentStatus.Finished]: 'already done',
  [EAgentStatus.Failed]: 'already failed',
  [EAgentStatus.Stopped]: 'already stopped',
  [EAgentStatus.Blocked]: 'blocked',
  [EAgentStatus.Paused]: 'paused with the move',
  [EAgentStatus.WaitingForModel]: 'waiting for model access',
}

const STILL_OUT: Record<EAgentStatus, boolean> = {
  [EAgentStatus.Running]: true,
  [EAgentStatus.Blocked]: true,
  [EAgentStatus.Finished]: false,
  [EAgentStatus.Failed]: false,
  [EAgentStatus.Stopped]: false,
  [EAgentStatus.Paused]: false,
  [EAgentStatus.WaitingForModel]: true,
}

const statusOf = (value: unknown): EAgentStatus | undefined =>
  Object.values(EAgentStatus).find((status) => status === value)

const stopNote = (call: ToolCall): string => {
  const status = statusOf(outputOf(call).status)
  return status === undefined ? 'stopped' : STOP_NOTE[status]
}

const AGENT_NOTE: Record<string, (call: ToolCall) => string> = {
  agent_spawn: () => 'running',
  agent_say: (call) => (outputOf(call).queued === true ? 'queued' : 'running'),
  agent_resume: () => 'running',
  agent_stop: stopNote,
}

const agentNameOf = (args: { call: ToolCall; cwd: string }): string => {
  const output = outputOf(args.call)
  const input = inputOf(args.call)
  const intent = str(output.intent) ?? str(input.intent)
  if (intent !== undefined && intent.trim() !== '') {
    return agentDisplayName({ agentType: str(output.agentType) ?? 'agent', intent })
  }

  return (
    str(output.agentType) ??
    str(input.agentType) ??
    str(output.name) ??
    str(output.to) ??
    str(input.to) ??
    str(input.agentId) ??
    str(output.sessionId) ??
    str(input.sessionId) ??
    'a sub-agent'
  )
}

const nonBlankName = (value: unknown): string | undefined => {
  const name = str(value)
  return name === undefined || name.trim() === '' ? undefined : name
}

const sessionActionOf = (call: ToolCall): Classification | null => {
  const action = SESSION_ACTION[call.name]
  if (action === undefined) return null
  const name =
    nonBlankName(outputOf(call).name) ??
    (action.titlesFromInput ? nonBlankName(inputOf(call).title) : undefined)

  return {
    klass: EToolClass.External,
    gather: null,
    line: name === undefined ? action.unnamed(call) : action.named(name),
    failed: call.state !== ECallState.Ok,
    note: call.state === ECallState.Ok ? action.note(call) : 'failed',
    metric: null,
    detail: detailOf(call).length > 0 ? EDetail.Output : EDetail.None,
  }
}

type Tally = { listed: number; running: number; blocked: number; ended: number }

function tallied(call: ToolCall): Tally {
  const listed = records(outputOf(call).agents)
  const statuses = listed.map((agent) => statusOf(agent.status))

  return {
    listed: listed.length,
    running: statuses.filter((status) => status === EAgentStatus.Running).length,
    blocked: statuses.filter((status) => status === EAgentStatus.Blocked).length,
    ended: statuses.filter((status) => status !== undefined && !STILL_OUT[status]).length,
  }
}

function listedNote(tally: Tally): string {
  if (tally.listed === 0) return 'none'
  if (tally.blocked > 0) return `${count(tally.blocked)} blocked`
  if (tally.running > 0) return `${count(tally.running)} running`
  if (tally.ended === tally.listed) return `${count(tally.ended)} ended`
  return plural(tally.listed, 'sub-agent')
}

function agentListing(call: ToolCall): Classification {
  const tally = tallied(call)

  return {
    klass: EToolClass.External,
    gather: null,
    line: 'Checked on the sub-agents',
    failed: call.state !== ECallState.Ok,
    note: call.state === ECallState.Ok ? listedNote(tally) : 'failed',
    metric: tally.listed,
    detail: EDetail.Output,
  }
}

export function agentCall(args: { call: ToolCall; cwd: string }): Classification | null {
  const { call } = args

  if (call.name === 'agent_list') return agentListing(call)

  const session = sessionActionOf(call)
  if (session !== null) return session

  const phrase = AGENT_LINE[call.name]
  const noted = AGENT_NOTE[call.name]
  if (phrase === undefined || noted === undefined) return null

  return {
    klass: EToolClass.External,
    gather: null,
    line: phrase(agentNameOf(args)),
    failed: call.state !== ECallState.Ok,
    note: call.state === ECallState.Ok ? noted(call) : 'failed',
    metric: null,
    detail: detailOf(call).length > 0 ? EDetail.Output : EDetail.None,
  }
}
