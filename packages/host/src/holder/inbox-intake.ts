import {
  hasUnconsumedArchiveStop,
  INBOX_KIND_RETRY,
  INBOX_KIND_STOP,
  logPendingInputIdsOfState,
  postedInboxIdsOfState,
  supersededRewindIdsOfState,
  unheldDraftOf,
  type EventDraft,
  type HostState,
  type InboxEntry,
  type PluginEventBody,
  type RecordBody,
  type RecordEvent,
} from '@dltech/atlas-core'
import type { AgentIntake, PendingDrain } from '@dltech/atlas-agent'

import {
  boundaryOpenOf,
  consumeQuietly,
  runLoggedCommands,
  turnOpenOf,
  type CommandGlue,
} from './command-intake-glue'
import { CommandIntake, isCommandKind } from './command-intake'
import { EIntakeScope, intakeThreadOf, skipsInChildScope } from './intake-scope'
import { heldEntriesOf } from './intake-rotation'
import {
  fetchInboxEntries,
  INBOX_INTAKE_MAX_PAGES,
  isResizeEntry,
  isWakeRetryEntry,
} from './held-inbox'
import { cancelOpenForMessage, drainEntries, drainLoggedAnswers } from './intake-entries'
import { OPERATOR_ANSWER_KIND } from './operator-answer'
import { AnswerPodWait, type AnswerPass, type IntakePreparation } from './answer-pod-wait'
import { commandIntakeOf, type InboxIntakeArgs } from './inbox-intake-args'
import { runIntakeCommands } from './inbox-run-commands'
import { consumedInboxIdsOf, loggedDrainablesOf, skillsForPassOf } from './logged-drainables'
import { drainLoggedNotices, releaseNothingDraft, type DraftRelease } from './notice-drain'
import { recoverUnfinishedCommands } from './recover-unfinished-commands'
import {
  drainDraftsOf,
  drainOrderOf,
  logStagedInputs,
  postedDraftsOf as postedDraftsFor,
  type AppendDrafts,
} from './staged-log'
import { resolveWithdraws, type WithdrawLookup } from './withdraw-plan'

export { INBOX_KIND_STOP }
export type { InboxIntakeArgs }

const needsWindow = (entry: InboxEntry): boolean =>
  entry.kind === INBOX_KIND_RETRY || isCommandKind(entry.kind)

export class InboxIntake implements AgentIntake {
  private readonly commandIntake: CommandIntake | undefined
  private queue: Promise<unknown> = Promise.resolve()
  private staged = new Map<number, InboxEntry>()
  private readonly append: AppendDrafts = (drafts) => this.appendDrafts(drafts)
  private readonly podWait = new AnswerPodWait()

  constructor(private readonly args: InboxIntakeArgs) {
    this.commandIntake = commandIntakeOf({
      args,
      logEvents: () => this.events(),
      isLogged: (inboxId) => this.isLogged(inboxId),
      append: (drafts) => this.appendDrafts(drafts),
    })
  }

  async logStaged(
    args: { willDrain?: (() => boolean) | undefined; prepared?: (() => boolean) | undefined } = {},
  ): Promise<readonly InboxEntry[] | undefined> {
    const child = this.args.scope === EIntakeScope.Child
    const logged = await this.serial(async () =>
      logStagedInputs({
        fetch: () => this.fetch(),
        willDrain: args.willDrain,
        prepared: args.prepared,
        resolveWithdraws: (entries) => this.withdrawsOf(entries),
        skips: (entry) => isResizeEntry(entry) || (child && skipsInChildScope(entry)),
        postedDraftsOf: (entry) => this.postedDraftsOf(entry),
        appendDrafts: (drafts) => this.appendDrafts(drafts),
        log: this.args.log,
      }),
    )
    this.podWait.interruptFor(logged)
    return logged
  }

  async prepare(preparation: IntakePreparation = {}): Promise<PendingDrain> {
    return await this.podWait.prepare({
      preparation,
      answers: this.args.operatorAnswers,
      drain: (pass) => this.serial(() => this.drain(pass)),
    })
  }

  async stage(): Promise<void> {
    await this.logStaged({ willDrain: () => false, prepared: () => true })
  }

  async hasQueued(): Promise<boolean> {
    return await this.serial(async () => {
      const entries = await this.fetch()
      return entries.length > 0 || logPendingInputIdsOfState(this.state()).length > 0
    })
  }

  async runCommands(entries: readonly InboxEntry[]): Promise<boolean> {
    return await this.serial(async () => {
      if (entries.some(needsWindow)) await this.args.record.eventCache().ready()
      return await runIntakeCommands({
        entries,
        intake: this.commandIntake,
        glue: this.commandGlue(),
        events: this.events(),
        state: this.state(),
        appendDrafts: this.append,
        release: this.releaseOf(),
      })
    })
  }

  async settleWakeRetries(entries: readonly InboxEntry[]): Promise<void> {
    const retries = entries.filter(isWakeRetryEntry)
    if (retries.length === 0) return
    await this.serial(async () => {
      await this.args.record.eventCache().ready()
      const glue = this.commandGlue()
      const consumed = consumedInboxIdsOf(this.events())
      for (const entry of retries) {
        if (consumed.has(entry.inboxId)) continue
        await consumeQuietly({ ...glue, entry })
      }
    })
  }

  private async drain(pass: AnswerPass): Promise<PendingDrain> {
    const fetched = await this.fetch()
    if (hasUnconsumedArchiveStop(fetched)) return { drafts: [], wakesTurn: false }
    const entries = await this.holdByRotation(fetched)
    const staged = new Set(fetched.map((entry) => entry.inboxId))
    const resolved = await this.withdrawsOf(entries)
    const before = entries.some(needsWindow) ? await this.window() : []
    const pendingBefore = this.state().pending
    const skills = skillsForPassOf(this.commandIntake)
    const release = this.releaseOf()
    const superseded =
      this.args.scope === EIntakeScope.Main
        ? supersededRewindIdsOfState({ entries, state: this.state() })
        : new Set<number>()
    const drained = await drainEntries({
      entries,
      events: before,
      scope: this.args.scope,
      resolved,
      superseded,
      glue: this.commandGlue(),
      appendDrafts: this.append,
      skills,
      release,
      ...pass,
      postAnswer: (entry) => this.appendDrafts(this.postedDraftsOf(entry)),
    })
    const { pending } = this.state()
    const readEntry = (inboxId: number) =>
      this.args.plane.readInboxEntry({ sessionId: this.args.sessionId, inboxId })
    const answersWake = await drainLoggedAnswers({
      ...this.args,
      ...pass,
      pending,
      staged,
      readEntry,
      glue: this.commandGlue(),
    })
    const noticesWake = await drainLoggedNotices({
      pending,
      staged,
      appendDrafts: this.append,
      release,
    })
    const logged = await loggedDrainablesOf({
      pending,
      staged,
      skills,
      intake: this.commandIntake,
      appendDrafts: this.append,
    })
    const order = drainOrderOf({
      staged: drained.drainable,
      logged,
      posted: postedInboxIdsOfState(this.state()),
    })
    if (order.length > 0) await cancelOpenForMessage(this.args)
    for (const item of order) await this.appendDrafts(drainDraftsOf(item))
    await runLoggedCommands({ ...this.commandGlue(), pending: pendingBefore, skills, readEntry })
    const wakesTurn = drained.wakesTurn || answersWake || noticesWake || order.length > 0
    return { drafts: [], wakesTurn }
  }

  private async holdByRotation(entries: readonly InboxEntry[]): Promise<readonly InboxEntry[]> {
    return await heldEntriesOf({ entries, rotation: this.args.rotation, scope: this.args.scope })
  }

  private async serial<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task)
    this.queue = run.catch(() => undefined)
    return await run
  }

  async recoverUnfinished(): Promise<void> {
    if (this.commandIntake === undefined) return
    await recoverUnfinishedCommands({
      intake: this.commandIntake,
      plane: this.args.plane,
      sessionId: this.args.sessionId,
      record: this.args.record,
      log: this.args.log,
    })
  }

  private releaseOf(): DraftRelease {
    const running = this.args.crewRunning
    if (this.args.scope !== EIntakeScope.Main || running === undefined) return releaseNothingDraft
    return (input) => (running() === 0 ? unheldDraftOf(input) : input)
  }

  private commandGlue(): CommandGlue {
    return {
      commandIntake: this.commandIntake,
      appendDrafts: (drafts) => this.appendDrafts(drafts),
      turnOpen: () => turnOpenOf({ record: this.args.record, threadId: this.args.threadId }),
      boundaryOpen: () =>
        boundaryOpenOf({ record: this.args.record, threadId: this.args.threadId }),
      now: this.args.now ?? Date.now,
      log: this.args.log,
    }
  }

  private async window(): Promise<readonly RecordEvent[]> {
    await this.args.record.eventCache().ready()
    return this.events()
  }

  private events(): readonly RecordEvent[] {
    return this.args.record.eventCache().loadedEvents()
  }

  private state(): HostState {
    return this.args.record.eventCache().hostState()
  }

  private isLogged(inboxId: number): boolean {
    return (
      this.state().pending.pending.some((entry) => entry.inboxId === inboxId) ||
      this.events().some((event) => event.type === 'input-posted' && event.inboxId === inboxId)
    )
  }

  private postedDraftsOf(entry: InboxEntry): RecordBody[] {
    if (entry.kind === OPERATOR_ANSWER_KIND && this.isLogged(entry.inboxId)) return []
    return postedDraftsFor({
      entry,
      resolveCommand: (target) => this.commandIntake?.resolve(target),
    })
  }

  private async withdrawsOf(entries: readonly InboxEntry[]): Promise<ReadonlySet<number>> {
    if (this.args.scope !== EIntakeScope.Main) return new Set<number>()
    const lookup: WithdrawLookup = {
      stagedOf: (inboxId) => this.staged.get(inboxId),
      pendingOf: (inboxId) => this.state().pending.pending.find((kept) => kept.inboxId === inboxId),
      postedDraftsOf: (entry) => this.postedDraftsOf(entry),
    }
    return await resolveWithdraws({ entries, lookup, appendDrafts: this.append })
  }

  private async appendDrafts(
    drafts: readonly (EventDraft | RecordBody | PluginEventBody)[],
  ): Promise<void> {
    await this.args.record.append({
      threadId: this.args.threadId,
      runId: this.args.runId(),
      drafts,
    })
  }

  private async fetch(): Promise<InboxEntry[]> {
    const entries = await fetchInboxEntries({
      plane: this.args.plane,
      sessionId: this.args.sessionId,
      forThread: intakeThreadOf(this.args),
      maxPages: INBOX_INTAKE_MAX_PAGES,
      log: this.args.log,
    })
    this.staged = new Map(entries.map((entry) => [entry.inboxId, entry]))
    return entries
  }
}
