import {
  EAgentLostCause,
  EKilledBy,
  EResumeOutcome,
  heldDraftOf,
  isTeammateType,
  lostAgentEnding,
  type AgentLost,
  type Attachment,
  type CrewRoomMember,
  type EventDraft,
  type RotationPendingAgent,
  type ThreadId,
} from '@dltech/atlas-core'
import type { PodCrew, SubagentSaid, SubagentSnapshot } from '@dltech/atlas-plugin-sdk'

import { ChildRun, type ChildRunArgs } from './child-run'
import type { CrewSender } from './child-message'
import { CHILD_READ_CONCURRENCY } from './child-reads'
import { endingKeyOf, postNotice, threadLastSeq } from './child-reports'
import { CrewSpawn, type CrewRoomArgs, type SpawnArgs } from './crew-spawn'
import { settledChildOf, type OpenChild } from './open-children'
import { pooledMap } from './pooled-map'

export type { CrewRoomArgs } from './crew-spawn'

class UnknownChild extends Error {}

export class CrewRoom {
  private readonly runs = new Map<ThreadId, ChildRun>()
  private readonly spawner: CrewSpawn
  private posts: Promise<void> = Promise.resolve()

  constructor(private readonly args: CrewRoomArgs) {
    this.spawner = new CrewSpawn({
      args: this.args,
      runs: this.runs,
      childArgs: () => this.childArgs(),
      holdOf: (draft) => this.holdOf(draft),
      postInOrder: (post) => this.postInOrder(post),
    })
  }

  spawn(args: SpawnArgs): Promise<SubagentSnapshot> {
    return this.spawner.spawn(args)
  }

  async adoptAll(children: readonly OpenChild[]): Promise<void> {
    await this.adoptList({ children, continueChildren: true })
  }

  async adoptAllSettled(children: readonly OpenChild[]): Promise<void> {
    await this.adoptList({ children, continueChildren: false })
  }

  private async adoptList(args: {
    children: readonly OpenChild[]
    continueChildren: boolean
  }): Promise<void> {
    const opened = await pooledMap({
      items: args.children,
      limit: CHILD_READ_CONCURRENCY,
      work: (child) => this.openedOf(child),
    })
    const failed = opened.find((entry) => entry.error !== undefined)
    if (failed !== undefined) throw failed.error
    for (const entry of opened) {
      if (entry.run !== undefined)
        await this.startAdopted({
          run: entry.run,
          child: entry.child,
          continueChildren: args.continueChildren,
        })
    }
  }

  private async openedOf(
    child: OpenChild,
  ): Promise<{ child: OpenChild; run?: ChildRun | undefined; error?: unknown }> {
    try {
      return { child, run: await this.openAdopted(child) }
    } catch (error) {
      return { child, error }
    }
  }

  async adopt(child: OpenChild): Promise<void> {
    const run = await this.openAdopted(child)
    if (run !== undefined) await this.startAdopted({ run, child, continueChildren: true })
  }

  private async openAdopted(child: OpenChild): Promise<ChildRun | undefined> {
    const adopted = await ChildRun.adopt({
      ...this.childArgs(),
      agentType: child.agentType,
      intent: child.intent,
      agentId: child.agentId,
      spawnedAt: child.spawnedAt,
      groupHold: (draft) => this.holdOf(draft),
      postHold: (post) => this.postInOrder(post),
      ...(child.group === undefined ? {} : { group: child.group }),
      ...(child.worktree === undefined ? {} : { worktree: child.worktree }),
      ...(child.settled === undefined ? {} : { settled: child.settled }),
    })
    if (!adopted.ok) {
      await this.lose({ child, lost: adopted.lost })
      return undefined
    }
    this.runs.set(adopted.run.agentId, adopted.run)
    return adopted.run
  }

  private async startAdopted(args: {
    run: ChildRun
    child: OpenChild
    continueChildren: boolean
  }): Promise<void> {
    if (!args.continueChildren) args.run.markSettleOnly()
    await args.run.finishAdopted()
    if (args.child.keepIdle === true || !args.continueChildren) return
    await args.run.continueTurn()
  }

  async say(args: {
    agentId: string
    text: string
    from?: CrewSender | undefined
    clientId?: string | undefined
    attachments?: readonly Attachment[] | undefined
  }): Promise<SubagentSaid | undefined> {
    const run = await this.runOrUndefined(args.agentId)
    return run === undefined
      ? undefined
      : await run.say({
          text: args.text,
          ...(args.from === undefined ? {} : { from: args.from }),
          ...(args.clientId === undefined ? {} : { clientId: args.clientId }),
          ...(args.attachments === undefined ? {} : { attachments: args.attachments }),
        })
  }

  async resume(args: { agentId: string }): Promise<EResumeOutcome> {
    const run = await this.runOrUndefined(args.agentId)
    if (run === undefined) return EResumeOutcome.UnknownAgent
    return await run.resume()
  }

  async retry(args: { agentId: string }): Promise<boolean> {
    const run = await this.runOrUndefined(args.agentId)
    if (run === undefined) return false
    await run.continueTurn({ retry: true })
    return true
  }

  async stop(args: { agentId: string }): Promise<SubagentSnapshot> {
    return await this.find(args.agentId).stop(EKilledBy.Model)
  }

  list(): readonly SubagentSnapshot[] {
    return [...this.runs.values()].map((run) => run.snapshot())
  }

  members(): readonly CrewRoomMember[] {
    return [...this.runs.values()].map((run) => run.member())
  }

  private holdOf(draft: EventDraft): EventDraft {
    return heldDraftOf({ input: draft, crew: this.members() })
  }

  private postInOrder(post: () => Promise<void>): Promise<void> {
    const queued = this.posts.then(post)
    this.posts = queued.catch(() => undefined)
    return queued
  }

  runningCount(): number {
    return [...this.runs.values()].filter((run) => run.isRunning()).length
  }

  runningAgents(): readonly RotationPendingAgent[] {
    return [...this.runs.values()].flatMap((run) => {
      const member = run.member()
      if (!run.isRunning() || run.hasEnded() || isTeammateType(member.agentType)) return []
      return [{ agentId: run.agentId, agentType: member.agentType, intent: run.intent }]
    })
  }

  hasRunning(): boolean {
    return this.runningCount() > 0
  }

  port(): PodCrew {
    return {
      spawn: (args) => this.spawn(args),
      say: (args) => this.say(args),
      stop: (args) => this.stop(args),
      resume: (args) => this.resume(args),
      list: () => this.list(),
      report: async () => {
        throw new Error(
          'only a sub-agent reports to the main agent; the main agent answers the user',
        )
      },
    }
  }

  async requestStopAll(): Promise<void> {
    const all = [...this.runs.values()]
    await Promise.all(all.map((run) => run.requestStop(EKilledBy.SessionEnd)))
    await Promise.all(all.map((run) => run.done))
  }

  async settleIdleAll(): Promise<void> {
    await Promise.all([...this.runs.values()].map((run) => run.endIdle(EKilledBy.SessionEnd)))
    this.disposeAll()
  }

  async stopAll(): Promise<void> {
    await this.requestStopAll()
    await this.settleIdleAll()
  }

  async close(args: { draining: boolean }): Promise<void> {
    if (args.draining) {
      await this.pauseAll()
      return
    }
    await this.stopAll()
  }

  async pauseAll(): Promise<void> {
    await Promise.all([...this.runs.values()].map((run) => run.pause()))
    this.disposeAll()
  }

  handoffAll(): void {
    for (const run of this.runs.values()) run.handoff()
  }

  disposeAll(): void {
    for (const run of this.runs.values()) run.dispose()
  }

  private childArgs(): Omit<ChildRunArgs, 'agentType' | 'intent'> {
    return { ...this.args, saySibling: (said) => this.say(said) }
  }

  private async runOrUndefined(agentId: string): Promise<ChildRun | undefined> {
    const live = this.runs.get(agentId as ThreadId)
    if (live !== undefined) return live
    return await this.reopen(agentId as ThreadId).catch((error: unknown) => {
      if (error instanceof UnknownChild) return undefined
      throw error
    })
  }

  private async reopen(agentId: ThreadId): Promise<ChildRun> {
    const settled = settledChildOf({
      events: await this.args.parentRecord.ownEvents({ threadId: this.args.parentThreadId }),
      threadId: this.args.parentThreadId,
      agentId,
    })
    if (settled === undefined) throw new UnknownChild(`no sub-agent ${agentId} in this session`)
    const adopted = await ChildRun.adopt({
      ...this.childArgs(),
      agentType: settled.agentType,
      intent: settled.intent,
      agentId,
      spawnedAt: settled.spawnedAt,
      groupHold: (draft) => this.holdOf(draft),
      postHold: (post) => this.postInOrder(post),
      ...(settled.group === undefined ? {} : { group: settled.group }),
      settled: { status: settled.status, endedAt: settled.endedAt },
      ...(settled.worktree === undefined ? {} : { worktree: settled.worktree }),
    })
    if (adopted.ok) {
      this.runs.set(adopted.run.agentId, adopted.run)
      return adopted.run
    }
    if (adopted.lost.cause === EAgentLostCause.RecordUnreadable) {
      throw new Error(`the log of sub-agent ${agentId} could not be read: ${adopted.lost.detail}`)
    }
    throw new UnknownChild(`no sub-agent ${agentId} in this session`)
  }

  private async lose(args: { child: OpenChild; lost: AgentLost }): Promise<void> {
    const seq = await threadLastSeq({
      plane: this.args.deps.plane,
      threadId: args.child.agentId,
    }).catch(() => 0)
    await postNotice(this.args, {
      event: lostAgentEnding({
        agent: args.child,
        progress: { turns: 0, toolCalls: 0, prose: '' },
        lost: args.lost,
      }),
      key: endingKeyOf({ agentId: args.child.agentId, seq }),
    })
  }

  private find(agentId: string): ChildRun {
    const run = this.runs.get(agentId as ThreadId)
    if (run === undefined) throw new Error(`no sub-agent ${agentId} in this session`)
    return run
  }
}
