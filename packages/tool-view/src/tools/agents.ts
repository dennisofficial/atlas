import { agentDisplayName, EAgentStatus } from '@dltech/atlas-core'

import { ECallState, type ToolCall } from '../tool-runs'
import {
  EAgentAction,
  ECountUnit,
  ESessionAction,
  ESessionRecipient,
  EStatus,
  ETargetKind,
  countOf,
  statusOf,
  type ToolMeasure,
} from '../view/target'
import { EDetail, EToolClass, type Classified } from './kinds'
import { detailOf, inputOf, outputOf, records, str } from './reading'

const AGENT_ACTION: Record<string, EAgentAction> = {
  agent_spawn: EAgentAction.Spawn,
  agent_say: EAgentAction.Say,
  agent_resume: EAgentAction.Resume,
  agent_stop: EAgentAction.Stop,
}

type SessionAction = {
  action: ESessionAction
  /** Whether an unnamed recipient is worth naming from the call. */
  recipient: boolean
  note: (call: ToolCall) => EStatus
  titlesFromInput: boolean
}

const recipientOf = (call: ToolCall): ESessionRecipient =>
  (str(outputOf(call).to) ?? str(inputOf(call).to)) === 'parent'
    ? ESessionRecipient.Parent
    : ESessionRecipient.Unnamed

const SESSION_ACTION: Record<string, SessionAction> = {
  archive_session: {
    action: ESessionAction.Archive,
    recipient: false,
    note: (call) => (outputOf(call).already === true ? EStatus.AlreadyArchived : EStatus.Done),
    titlesFromInput: false,
  },
  rename_session: {
    action: ESessionAction.Rename,
    recipient: false,
    note: () => EStatus.Done,
    titlesFromInput: true,
  },
  send_message: {
    action: ESessionAction.Message,
    recipient: true,
    note: (call) => (outputOf(call).queued === true ? EStatus.Queued : EStatus.Running),
    titlesFromInput: false,
  },
  spawn_session: {
    action: ESessionAction.Spawn,
    recipient: false,
    note: () => EStatus.Running,
    titlesFromInput: true,
  },
  spawn_teammate: {
    action: ESessionAction.Teammate,
    recipient: false,
    note: () => EStatus.Running,
    titlesFromInput: true,
  },
}

const STOP_NOTE: Record<EAgentStatus, EStatus> = {
  [EAgentStatus.Running]: EStatus.Stopping,
  [EAgentStatus.Finished]: EStatus.AlreadyDone,
  [EAgentStatus.Failed]: EStatus.AlreadyFailed,
  [EAgentStatus.Stopped]: EStatus.AlreadyStopped,
  [EAgentStatus.Blocked]: EStatus.Blocked,
  [EAgentStatus.Paused]: EStatus.Paused,
  [EAgentStatus.WaitingForModel]: EStatus.WaitingForModel,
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

const statusOfAgent = (value: unknown): EAgentStatus | undefined =>
  Object.values(EAgentStatus).find((status) => status === value)

const stopNote = (call: ToolCall): EStatus => {
  const status = statusOfAgent(outputOf(call).status)
  return status === undefined ? EStatus.Stopped : STOP_NOTE[status]
}

const AGENT_NOTE: Record<string, (call: ToolCall) => EStatus> = {
  agent_spawn: () => EStatus.Running,
  agent_say: (call) => (outputOf(call).queued === true ? EStatus.Queued : EStatus.Running),
  agent_resume: () => EStatus.Running,
  agent_stop: stopNote,
}

const agentNameOf = (args: { call: ToolCall; cwd: string }): string | undefined => {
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
    str(input.sessionId)
  )
}

const nonBlankName = (value: unknown): string | undefined => {
  const name = str(value)
  return name === undefined || name.trim() === '' ? undefined : name
}

const outcome = (call: ToolCall, ok: EStatus): ToolMeasure =>
  statusOf(call.state === ECallState.Ok ? ok : EStatus.Failed)

const sessionActionOf = (call: ToolCall): Classified | null => {
  const action = SESSION_ACTION[call.name]
  if (action === undefined) return null
  const name =
    nonBlankName(outputOf(call).name) ??
    (action.titlesFromInput ? nonBlankName(inputOf(call).title) : undefined)

  return {
    klass: EToolClass.External,
    gather: null,
    target: {
      kind: ETargetKind.Session,
      action: action.action,
      ...(name === undefined ? {} : { value: name }),
      ...(action.recipient && name === undefined ? { recipient: recipientOf(call) } : {}),
    },
    failed: call.state !== ECallState.Ok,
    measure: outcome(call, action.note(call)),
    metric: null,
    detail: detailOf(call).length > 0 ? EDetail.Output : EDetail.None,
  }
}

type Tally = { listed: number; running: number; blocked: number; ended: number }

function tallied(call: ToolCall): Tally {
  const listed = records(outputOf(call).agents)
  const statuses = listed.map((agent) => statusOfAgent(agent.status))

  return {
    listed: listed.length,
    running: statuses.filter((status) => status === EAgentStatus.Running).length,
    blocked: statuses.filter((status) => status === EAgentStatus.Blocked).length,
    ended: statuses.filter((status) => status !== undefined && !STILL_OUT[status]).length,
  }
}

function listedMeasure(tally: Tally): ToolMeasure {
  if (tally.listed === 0) return statusOf(EStatus.Empty)
  if (tally.blocked > 0) return countOf(ECountUnit.Blocked, tally.blocked)
  if (tally.running > 0) return countOf(ECountUnit.Running, tally.running)
  if (tally.ended === tally.listed) return countOf(ECountUnit.Ended, tally.ended)
  return countOf(ECountUnit.SubAgent, tally.listed)
}

function agentListing(call: ToolCall): Classified {
  const tally = tallied(call)

  return {
    klass: EToolClass.External,
    gather: null,
    target: { kind: ETargetKind.SubAgents },
    failed: call.state !== ECallState.Ok,
    measure: call.state === ECallState.Ok ? listedMeasure(tally) : statusOf(EStatus.Failed),
    metric: tally.listed,
    detail: EDetail.Output,
  }
}

export function agentCall(args: { call: ToolCall; cwd: string }): Classified | null {
  const { call } = args

  if (call.name === 'agent_list') return agentListing(call)

  const session = sessionActionOf(call)
  if (session !== null) return session

  const action = AGENT_ACTION[call.name]
  const noted = AGENT_NOTE[call.name]
  if (action === undefined || noted === undefined) return null
  const name = agentNameOf(args)

  return {
    klass: EToolClass.External,
    gather: null,
    target: { kind: ETargetKind.Agent, action, ...(name === undefined ? {} : { value: name }) },
    failed: call.state !== ECallState.Ok,
    measure: outcome(call, noted(call)),
    metric: null,
    detail: detailOf(call).length > 0 ? EDetail.Output : EDetail.None,
  }
}
