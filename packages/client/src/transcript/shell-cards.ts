import {
  countedNoun,
  type Event,
  type EventOfType,
  shellKey,
  shellsLifecycle,
  EMPTY_PENDING,
  type PendingInputsState,
  type RecordEvent,
} from '@dltech/atlas-core'

import { queuedShellEndingsOf, shellFinishesOf, type QueuedShellEnding } from './inbox-endings'
import { shellEndingFailed } from './shell-ended-line'
import { ESpawnTone, spawnCountsOf, spawnToneOf } from './spawn-rows'
import { coveredMsOf, workIntervalsOf, type WorkInterval } from './spawn-work'
import { spawnWorkIntervalsOf, type SpawnItem } from './spawns'

export enum EShellTone {
  Running = 'running',
  Done = 'done',
  Failed = 'failed',
}

export type ShellCardItem = {
  id: string
  command: string
  description?: string | undefined
  tone: EShellTone
  at?: string | undefined
  endedAt?: string | undefined
  queuedInboxId?: number | undefined
}

export type ShellCards = {
  docked: ShellCardItem[]
  landed: ReadonlyMap<string, ShellCardItem>
}

export const NO_SHELL_CARDS: ShellCards = { docked: [], landed: new Map() }

const shellToneOf = (
  ending: EventOfType<'background-shell-ended'> | QueuedShellEnding['ending'],
): EShellTone => (shellEndingFailed(ending) ? EShellTone.Failed : EShellTone.Done)

const settledByQueue = (
  queued: QueuedShellEnding | undefined,
): Pick<ShellCardItem, 'tone' | 'endedAt' | 'queuedInboxId'> =>
  queued === undefined
    ? { tone: EShellTone.Running }
    : { tone: shellToneOf(queued.ending), endedAt: queued.at, queuedInboxId: queued.inboxId }

const timeOf = (at: string | undefined): number | undefined => {
  if (at === undefined) return undefined
  const time = Date.parse(at)
  return Number.isNaN(time) ? undefined : time
}

export function shellCardsOf(args: {
  events: readonly RecordEvent[]
  pending?: PendingInputsState | undefined
}): ShellCards {
  const queued = queuedShellEndingsOf(args.pending ?? EMPTY_PENDING)
  const finishes = shellFinishesOf(args.events)
  const landed = new Map<string, ShellCardItem>()
  const docked: ShellCardItem[] = []
  for (const lifecycle of shellsLifecycle(args.events as readonly Event[])) {
    const ended = lifecycle.ending
    const key = shellKey(lifecycle.started)
    if (ended === undefined) {
      docked.push({
        id: key,
        command: lifecycle.command,
        ...settledByQueue(queued.get(key)),
        ...(lifecycle.description === undefined ? {} : { description: lifecycle.description }),
        at: lifecycle.started.at,
      })
      continue
    }
    const tone = shellToneOf(ended)
    if (tone !== EShellTone.Failed) continue
    landed.set(ended.id as string, {
      id: key,
      command: lifecycle.command,
      tone,
      ...(lifecycle.description === undefined ? {} : { description: lifecycle.description }),
      at: lifecycle.started.at,
      endedAt: finishes.get(key) ?? ended.at,
    })
  }
  docked.sort((left, right) => (timeOf(left.at) ?? 0) - (timeOf(right.at) ?? 0))
  return { docked, landed }
}

export enum ECardMemberKind {
  Agent = 'agent',
  Shell = 'shell',
}

export type CardMember<TAgent = SpawnItem> =
  | { kind: ECardMemberKind.Agent; item: TAgent }
  | { kind: ECardMemberKind.Shell; item: ShellCardItem }

export const agentMembersOf = <TAgent>(items: readonly TAgent[]): CardMember<TAgent>[] =>
  items.map((item) => ({ kind: ECardMemberKind.Agent, item }))

export const shellMembersOf = (items: readonly ShellCardItem[]): CardMember[] =>
  items.map((item) => ({ kind: ECardMemberKind.Shell, item }))

export type CardSummary = {
  title: string
  counts: string
  spanMs: number
  running: boolean
  failed: boolean
  stopped: boolean
}

const SHELL_SPAWN_TONE: Record<EShellTone, ESpawnTone> = {
  [EShellTone.Running]: ESpawnTone.Running,
  [EShellTone.Done]: ESpawnTone.Done,
  [EShellTone.Failed]: ESpawnTone.Failed,
}

const memberToneOf = (member: CardMember): ESpawnTone =>
  member.kind === ECardMemberKind.Shell
    ? SHELL_SPAWN_TONE[member.item.tone]
    : spawnToneOf(member.item.status)

const titleOf = (members: readonly CardMember[]): string => {
  const only = members.length === 1 ? members[0] : undefined
  if (only === undefined) {
    const shells = members.filter((member) => member.kind === ECardMemberKind.Shell).length
    if (shells === 0) return countedNoun({ count: members.length, noun: 'sub-agent' })
    if (shells === members.length) return countedNoun({ count: shells, noun: 'shell' })
    return `${countedNoun({ count: members.length - shells, noun: 'sub-agent' })}, ${countedNoun({ count: shells, noun: 'shell' })}`
  }
  if (only.kind === ECardMemberKind.Shell) return only.item.description ?? only.item.command
  const intent = only.item.intent.trim()
  return intent.length === 0 ? only.item.agentType : intent
}

const memberIntervalsOf = (member: CardMember, now: number): WorkInterval[] => {
  if (member.kind === ECardMemberKind.Agent) return spawnWorkIntervalsOf({ item: member.item, now })
  const { at, endedAt } = member.item
  return workIntervalsOf({
    spans: at === undefined ? [] : [{ startedAt: at, endedAt }],
    now,
    running: member.item.tone === EShellTone.Running,
  })
}

const spanOf = (members: readonly CardMember[], now: number): number =>
  coveredMsOf(members.flatMap((member) => memberIntervalsOf(member, now)))

export const cardMemberRunning = (member: CardMember): boolean =>
  memberToneOf(member) === ESpawnTone.Running

export const cardMemberFailed = (member: CardMember): boolean =>
  memberToneOf(member) === ESpawnTone.Failed

export function cardSummaryOf(args: { members: readonly CardMember[]; now: number }): CardSummary {
  const running = args.members.some((member) => cardMemberRunning(member))
  const tones = args.members.map(memberToneOf)
  return {
    title: titleOf(args.members),
    counts: spawnCountsOf(tones),
    spanMs: spanOf(args.members, args.now),
    running,
    failed: !running && args.members.some((member) => cardMemberFailed(member)),
    stopped: tones.length > 0 && tones.every((tone) => tone === ESpawnTone.Stopped),
  }
}
