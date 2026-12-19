import {
  ELane,
  spawnStepKeyOf,
  spawnsInStepOf,
  type EventDraft,
  type RecordEvent,
} from '@dltech/atlas-core'
import { ETurnStatus } from '@dltech/atlas-agent'

import { createAgent } from '../index'
import { laneDraftOf } from '../lanes'
import type { Agent, SendInput, TurnResult } from '../types'
import { SpawnGroups, type SubAgentEnding } from './group'
import { endingsTextOf, receiptTextOf } from './notice'
import type { SubAgentsPluginOptions } from './types'

export const SUB_AGENT_SENDER = 'sub-agent'

const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

export type SpawnReceipt = {
  agentId: string
  threadId: string
  groupSize: number
  modelText: string
}

export type SpawnResult = { ok: true; receipt: SpawnReceipt } | { ok: false; reason: string }

export type SpawnArgs = {
  idempotencyKey: string
  brief: string
  projectDirectory: string
  events: readonly RecordEvent[]
}

export class SubAgentRuns {
  private readonly children = new Map<string, Agent>()
  private readonly groups = new SpawnGroups()
  private readonly runs = new Set<Promise<void>>()
  private tail: Promise<void> = Promise.resolve()
  private closed = false

  constructor(
    private readonly args: {
      options: SubAgentsPluginOptions
      deliver: (input: SendInput) => Promise<unknown>
      deliverIntoRunning: (input: SendInput) => Promise<boolean>
      closed: () => boolean
      activate: () => void
      deactivate: () => void
    },
  ) {}

  spawn(args: SpawnArgs): SpawnResult {
    if (this.args.closed()) {
      return { ok: false, reason: 'This agent is closed, so no sub-agent was started.' }
    }
    const agentId = `sub-agent-${args.idempotencyKey}`
    const child = this.childOf({ agentId, projectDirectory: args.projectDirectory })
    const groupSize = spawnsInStepOf(args.events)
    const groupKey = spawnStepKeyOf(args.events) ?? agentId
    this.children.set(agentId, child)
    if (this.children.size === 1) this.args.activate()
    this.groups.open({ key: groupKey, agentId })
    this.start({ child, agentId, brief: args.brief })
    return {
      ok: true,
      receipt: {
        agentId,
        threadId: agentId,
        groupSize,
        modelText: receiptTextOf({ agentId, threadId: agentId, groupSize }),
      },
    }
  }

  takeHeldDrafts(): readonly EventDraft[] {
    if (this.args.closed()) return []
    const endings = this.groups.takeHeld()
    if (endings.length === 0) return []
    return [laneDraftOf(this.noticeOf(endingsTextOf(endings)))]
  }

  runningAgentIds(): readonly string[] {
    return this.groups.runningAgentIds()
  }

  async close(): Promise<void> {
    if (this.closed) return
    this.closed = true
    this.groups.clear()
    for (const child of this.children.values()) child.interrupt()
    await Promise.allSettled([...this.runs])
  }

  private childOf(args: { agentId: string; projectDirectory: string }): Agent {
    const { options } = this.args
    return createAgent({
      model: options.model,
      threadId: args.agentId,
      cwd: args.projectDirectory,
      tools: options.tools,
      systemPrompt: options.systemPrompt,
      toolApproval: options.toolApproval,
      maxSteps: options.maxSteps,
      timeoutMs: options.timeoutMs,
      analytics: false,
    })
  }

  private start(args: { child: Agent; agentId: string; brief: string }): void {
    const run = this.run(args).catch((error: unknown) => {
      console.error('Sub-agent notice delivery failed', error)
    })
    this.runs.add(run)
    void run.finally(() => this.runs.delete(run))
  }

  private async run(args: { child: Agent; agentId: string; brief: string }): Promise<void> {
    const ending = await this.endingOf(args)
    this.children.delete(args.agentId)
    if (this.children.size === 0) this.args.deactivate()
    if (this.args.closed()) return
    await this.serialize(() => this.settleAndDeliver(ending))
  }

  private async settleAndDeliver(ending: SubAgentEnding): Promise<void> {
    if (this.args.closed()) return
    const endings = await this.groups.settle({
      ending,
      join: async (joined) => this.args.deliverIntoRunning(this.noticeOf(endingsTextOf(joined))),
    })
    if (this.closed || endings === undefined) return
    await this.args.deliver(this.noticeOf(endingsTextOf(endings)))
  }

  private serialize(task: () => Promise<void>): Promise<void> {
    const next = this.tail.then(task)
    this.tail = next.catch(() => undefined)
    return next
  }

  private noticeOf(text: string): SendInput {
    return { lane: ELane.Notice, from: SUB_AGENT_SENDER, text }
  }

  private async endingOf(args: {
    child: Agent
    agentId: string
    brief: string
  }): Promise<SubAgentEnding> {
    try {
      return await this.endingFrom({ ...args, outcome: await args.child.send(args.brief) })
    } catch (error) {
      return { agentId: args.agentId, clean: false, text: `failed: ${reasonOf(error)}` }
    }
  }

  private async endingFrom(args: {
    child: Agent
    agentId: string
    outcome: TurnResult
  }): Promise<SubAgentEnding> {
    const { agentId, outcome } = args
    switch (outcome.status) {
      case ETurnStatus.Completed: {
        const text = outcome.text ?? (await args.child.lastText())
        return { agentId, clean: true, text: text ?? 'it completed without a reply' }
      }
      case ETurnStatus.Paused:
        return {
          agentId,
          clean: false,
          text: `paused for approval on "${outcome.callId}": pass the approval in the sub-agent tool policy`,
        }
      case ETurnStatus.Failed:
        return { agentId, clean: false, text: `failed: ${outcome.message}` }
      default:
        return {
          agentId,
          clean: false,
          text: `stopped: ${outcome.stopReason ?? outcome.status}`,
        }
    }
  }
}
