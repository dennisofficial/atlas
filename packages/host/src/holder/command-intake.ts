import {
  COMMAND_INBOX_PREFIX,
  type Command,
  type CommandCheckpoints,
  type CommandContext,
  type CommandHandler,
  type CommandRegistry,
} from '@dltech/atlas-commands'
import type { ControlPlane } from '@dltech/atlas-control'
import {
  EInputConsumed,
  type EResumeOutcome,
  type Event,
  type EventDraft,
  type InboxEntry,
  type InputMessage,
  type ModelPort,
  type PluginEventBody,
  type RecordBody,
  type RecordEvent,
  type RotationPendingAgent,
  type VisibilityState,
} from '@dltech/atlas-core'
import type { PodSlash } from '@dltech/atlas-plugin-sdk'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'

import { refuseFailedCommand } from './command-failure'
import {
  ETextPlan,
  lazySkillNamesOf,
  planTextInput,
  type SkillNames,
  type CommandHandlers,
  type ControlHandlers,
  type TextPlan,
} from './text-command'

export type { CommandHandlers, ControlHandlers } from './text-command'

export const isCommandKind = (kind: string): boolean => kind.startsWith(COMMAND_INBOX_PREFIX)

export type CommandIntakeArgs = {
  plane: ControlPlane
  commands: CommandRegistry
  handlers: CommandHandlers
  controlHandlers: ControlHandlers
  slash?: PodSlash | undefined
  sessionId: string
  model?: ModelPort | undefined
  visibleEvents(): readonly Event[]
  logEvents(): readonly RecordEvent[]
  visibility(): VisibilityState
  windowTokens?: (() => number | null) | undefined
  crew?: { resume(args: { agentId: string }): Promise<EResumeOutcome> } | undefined
  mainThreadId?: string | undefined
  checkpoints?: CommandCheckpoints | undefined
  childrenRunning?: (() => number) | undefined
  childrenAgents?: (() => readonly RotationPendingAgent[]) | undefined
  isLogged(inboxId: number): boolean
  append(drafts: readonly (EventDraft | RecordBody | PluginEventBody)[]): Promise<void>
  log?: LogPort | undefined
}

type Resolved = { command: Command; handler: CommandHandler<unknown> | undefined }
export type CommandPlan = Extract<TextPlan, { kind: ETextPlan.Command }>
type SkillPlan = Extract<TextPlan, { kind: ETextPlan.Skill }>

export enum ESkillDrafts {
  Loaded = 'loaded',
  Refused = 'refused',
  Unavailable = 'unavailable',
}

export type SkillDrafts =
  | { kind: ESkillDrafts.Loaded; drafts: readonly EventDraft[] }
  | { kind: ESkillDrafts.Refused; reason: string }
  | { kind: ESkillDrafts.Unavailable }

const missingHandlerReason = (command: Command) => `/${command.spec.name} cannot run on this host`

const payloadOf = (payload: string): unknown => {
  try {
    return JSON.parse(payload)
  } catch {
    return undefined
  }
}

export class CommandIntake {
  constructor(private readonly args: CommandIntakeArgs) {}

  planText(text: string, skills?: SkillNames | undefined): Promise<TextPlan> {
    return planTextInput({
      text,
      commands: this.args.commands,
      handlers: this.args.handlers,
      controlHandlers: this.args.controlHandlers,
      slash: this.args.slash,
      ...(skills === undefined ? {} : { skills }),
      log: this.args.log,
    })
  }

  skillsForPass(): SkillNames {
    return lazySkillNamesOf({ slash: this.args.slash, log: this.args.log })
  }

  async draftsOfSkill(plan: SkillPlan): Promise<SkillDrafts> {
    const slash = this.args.slash
    if (slash === undefined) return { kind: ESkillDrafts.Unavailable }
    try {
      const loaded = await slash.load({ name: plan.name, argumentText: plan.argumentText })
      return loaded.ok
        ? { kind: ESkillDrafts.Loaded, drafts: loaded.drafts }
        : { kind: ESkillDrafts.Refused, reason: loaded.reason }
    } catch (error) {
      this.args.log?.warn({
        source: 'holder.command',
        message: `loading the ${plan.name} skill failed, so the text stays a message`,
        ...logFieldsOf({ error }),
      })
      return { kind: ESkillDrafts.Unavailable }
    }
  }

  resolve(entry: InboxEntry): Resolved | undefined {
    const command = this.args.commands.byInboxKind.get(entry.kind)
    if (command === undefined) return undefined
    return { command, handler: this.args.handlers.get(entry.kind) }
  }

  async run(params: {
    entry: InboxEntry
    command: Command
    handler: CommandHandler<unknown> | undefined
  }) {
    const { entry } = params
    const { inboxId } = entry
    const posted: RecordBody[] = this.isLogged(inboxId)
      ? []
      : [{ type: 'input-posted', inboxId, kind: entry.kind, postedAt: entry.postedAt }]
    await this.args.append([
      ...posted,
      { type: 'input-consumed', inboxId, consumed: EInputConsumed.Command },
    ])
    if (params.handler === undefined) {
      await this.refuse({ inboxId, reason: missingHandlerReason(params.command) })
      return
    }
    const parsed = params.command.spec.args.safeParse(payloadOf(params.entry.payload))
    if (!parsed.success) {
      await this.refuse({ inboxId, reason: parsed.error.message })
      return
    }
    await this.invoke({ ...params, handler: params.handler, args: parsed.data })
  }

  async runText(params: {
    entry: InboxEntry
    message: InputMessage
    plan: TextPlan
  }): Promise<void> {
    const { inboxId } = params.entry
    await this.stageText(params)
    if (params.plan.kind === ETextPlan.Refused) {
      await this.refuse({ inboxId, reason: params.plan.reason })
      return
    }
    if (params.plan.kind !== ETextPlan.Command) return
    await this.args.append([
      {
        type: 'input-consumed',
        inboxId,
        consumed: EInputConsumed.Command,
        command: params.plan.consumed,
      },
    ])
    await this.invokePlan({ entry: params.entry, plan: params.plan })
  }

  async refuseText(params: {
    entry: InboxEntry
    message: InputMessage
    reason: string
  }): Promise<void> {
    await this.stageText({ entry: params.entry, message: params.message })
    await this.refuse({ inboxId: params.entry.inboxId, reason: params.reason })
  }

  async stageText(params: { entry: InboxEntry; message: InputMessage }): Promise<void> {
    if (this.isLogged(params.entry.inboxId)) return
    await this.args.append([
      {
        type: 'input-posted',
        inboxId: params.entry.inboxId,
        kind: params.entry.kind,
        postedAt: params.entry.postedAt,
        message: params.message,
      },
    ])
  }

  async replayText(params: { entry: InboxEntry; plan: TextPlan }): Promise<void> {
    if (params.plan.kind !== ETextPlan.Command) return
    await this.invokePlan({ entry: params.entry, plan: params.plan })
  }

  async replay({ entry }: { entry: InboxEntry }): Promise<void> {
    const resolved = this.resolve(entry)
    if (resolved === undefined) {
      this.args.log?.warn({
        source: 'holder.command',
        message: `inbox entry ${entry.inboxId} of kind "${entry.kind}" cannot be replayed: no handler`,
      })
      return
    }
    if (resolved.handler === undefined) {
      await this.refuse({
        inboxId: entry.inboxId,
        reason: missingHandlerReason(resolved.command),
      })
      return
    }
    const parsed = resolved.command.spec.args.safeParse(payloadOf(entry.payload))
    if (!parsed.success) {
      await this.refuse({ inboxId: entry.inboxId, reason: parsed.error.message })
      return
    }
    await this.invoke({ entry, ...resolved, handler: resolved.handler, args: parsed.data })
  }

  private isLogged(inboxId: number): boolean {
    return this.args.isLogged(inboxId)
  }

  private async invokePlan(params: { entry: InboxEntry; plan: CommandPlan }): Promise<void> {
    const { entry, plan } = params
    if ('pod' in plan.run) {
      await this.invoke({ entry, command: plan.command, handler: plan.run.pod, args: plan.args })
      return
    }
    try {
      await plan.run.control({
        plane: this.args.plane,
        sessionId: this.args.sessionId,
        args: plan.args,
      })
    } catch (error) {
      await refuseFailedCommand({
        error,
        command: plan.command,
        refuse: (reason) => this.refuse({ inboxId: entry.inboxId, reason }),
        log: this.args.log,
      })
    }
  }

  private async invoke(params: {
    entry: InboxEntry
    command: Command
    handler: CommandHandler<unknown>
    args: unknown
  }): Promise<void> {
    const { entry, command, handler, args } = params
    const { inboxId } = entry
    const context: CommandContext<unknown> = {
      args,
      sessionId: this.args.sessionId,
      inboxId,
      model: this.args.model,
      visibleEvents: this.args.visibleEvents,
      logEvents: this.args.logEvents,
      visibility: this.args.visibility,
      ...(this.args.windowTokens === undefined ? {} : { windowTokens: this.args.windowTokens }),
      runningChildren: () => this.args.childrenRunning?.() ?? 0,
      runningAgents: () => this.args.childrenAgents?.() ?? [],
      ...(this.args.crew === undefined ? {} : { crew: this.args.crew }),
      ...(this.args.mainThreadId === undefined ? {} : { mainThreadId: this.args.mainThreadId }),
      ...(this.args.checkpoints === undefined ? {} : { checkpoints: this.args.checkpoints }),
      append: this.args.append,
      log: (message) =>
        this.args.log?.info({
          source: 'holder.command',
          message: `${command.spec.name}: ${message}`,
        }),
    }
    try {
      const result = await handler(context)
      if (result.kind === 'refused') await this.refuse({ inboxId, reason: result.reason })
    } catch (error) {
      await refuseFailedCommand({
        error,
        command,
        refuse: (reason) => this.refuse({ inboxId, reason }),
        log: this.args.log,
      })
    }
  }

  private async refuse(params: { inboxId: number; reason: string }): Promise<void> {
    await this.args.append([{ type: 'input-refused', ...params }])
  }
}
