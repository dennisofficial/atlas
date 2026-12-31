import type { AgentModel } from '../../../agents/agent-model'
import { EAgentStatus } from '../../../agents/status'
import { recordsLifecycle } from '../../../events/notice-stage'
import type { RecordEvent } from '../../event'
import type { StepInput } from '../types'

export type CrewSpawn = {
  agentId: string
  agentType: string
  intent: string
  group: string | undefined
  spawnedAt: string
  worktree: Extract<RecordEvent, { type: 'agent-spawned' }>['worktree']
  callId: string | undefined
  model?: AgentModel | undefined
}

export type CrewEnding = { status: EAgentStatus; endedAt: string; seq: number }

export type CrewChild = {
  spawn: CrewSpawn
  lifecycleSeq: number
  ending: CrewEnding | undefined
  answered: boolean
}

export type CrewFold = {
  children: ReadonlyMap<string, CrewChild>
  openCalls: ReadonlyMap<string, string>
}

export const initial: CrewFold = { children: new Map(), openCalls: new Map() }

const settledStatusOf = (status: EAgentStatus): EAgentStatus =>
  status === EAgentStatus.Running ? EAgentStatus.Stopped : status

const withSpawn = (fold: CrewFold, event: Extract<RecordEvent, { type: 'agent-spawned' }>) => {
  const spawn: CrewSpawn = {
    agentId: event.agentId,
    agentType: event.agentType,
    intent: event.intent,
    group: event.group,
    spawnedAt: event.at,
    worktree: event.worktree,
    callId: event.callId,
    ...(event.model === undefined ? {} : { model: event.model }),
  }
  const prior = fold.children.get(event.agentId)
  const children = new Map(fold.children).set(event.agentId, {
    spawn,
    lifecycleSeq: event.seq,
    ending: prior?.ending,
    answered: false,
  })
  const openCalls =
    event.callId === undefined
      ? fold.openCalls
      : new Map(fold.openCalls).set(event.callId, event.agentId)
  return { children, openCalls }
}

const withModel = (
  fold: CrewFold,
  event: Extract<RecordEvent, { type: 'agent-model-set' }>,
): CrewFold => {
  const child = fold.children.get(event.agentId)
  if (child === undefined) return fold
  const spawn = { ...child.spawn, model: event.model }
  return { ...fold, children: new Map(fold.children).set(event.agentId, { ...child, spawn }) }
}

export const step = (fold: CrewFold, input: StepInput): CrewFold => {
  const { event } = input
  if (event.type === 'agent-model-set') return withModel(fold, event)
  if (!input.surviving) return fold
  if (event.type === 'agent-spawned') return withSpawn(fold, event)
  if (event.type === 'agent-restarted') {
    const child = fold.children.get(event.agentId)
    if (child === undefined) return fold
    const children = new Map(fold.children).set(event.agentId, {
      ...child,
      lifecycleSeq: event.seq,
    })
    return { ...fold, children }
  }
  if (event.type === 'agent-ended') {
    if (!recordsLifecycle(event)) return fold
    const child = fold.children.get(event.agentId)
    const ending = { status: settledStatusOf(event.status), endedAt: event.at, seq: event.seq }
    if (child === undefined) return fold
    return { ...fold, children: new Map(fold.children).set(event.agentId, { ...child, ending }) }
  }
  if (event.type !== 'tool-result' || event.callId === undefined) return fold
  const agentId = fold.openCalls.get(event.callId)
  const child = agentId === undefined ? undefined : fold.children.get(agentId)
  if (agentId === undefined || child === undefined) return fold
  const openCalls = new Map(fold.openCalls)
  openCalls.delete(event.callId)
  return {
    openCalls,
    children: new Map(fold.children).set(agentId, { ...child, answered: true }),
  }
}
