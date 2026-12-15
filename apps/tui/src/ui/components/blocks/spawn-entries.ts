import { isTeammateType, recordsLifecycle, type RecordEvent } from '@dltech/atlas-core'
import {
  ECardMemberKind,
  EEntryKind,
  eventIdOfEntryKey,
  NO_SHELL_CARDS,
  sameSpawnGroup,
  type CardMember,
  type ShellCards,
  type ShellCardItem,
  type SpawnItem,
  type TranscriptEntry,
} from '@dltech/atlas-client/transcript'

export enum ESpawnDisplayKind {
  Entry = 'entry',
  Group = 'spawn-group',
}

export type SpawnDisplayEntry =
  | { kind: ESpawnDisplayKind.Entry; key: string; entry: TranscriptEntry }
  | { kind: ESpawnDisplayKind.Group; key: string; members: CardMember[] }

type SpawnToken = { kind: 'spawn'; item: SpawnItem }

type ShellToken = { kind: 'shell'; shell: ShellCardItem }

type EntryToken = { kind: 'entry'; key: string; entry: TranscriptEntry }

type Token = SpawnToken | ShellToken | EntryToken

export const DOCK_KEY = 'spawn-dock'

type EndingEvent = Extract<RecordEvent, { type: 'agent-ended' }>

type Endings = {
  anchors: ReadonlyMap<string, ReadonlySet<string>>
  seqs: ReadonlyMap<string, number>
  endedSeqs: ReadonlyMap<string, number>
}

const NO_ENDINGS: Endings = { anchors: new Map(), seqs: new Map(), endedSeqs: new Map() }

const endingAgentIdOf = (entry: TranscriptEntry): string | undefined =>
  entry.kind === EEntryKind.AgentEnded ? entry.agentId : undefined

const timeOf = (at: string | null | undefined): number | undefined => {
  if (at === null || at === undefined) return undefined
  const time = Date.parse(at)
  return Number.isNaN(time) ? undefined : time
}

function endingsOf(events: readonly RecordEvent[] | undefined): Endings {
  if (events === undefined) return NO_ENDINGS
  const seqs = new Map<string, number>()
  const endedSeqs = new Map<string, number>()
  const ended = new Map<string, EndingEvent>()
  const restartedAt = new Map<string, number>()
  const copies = new Map<string, string[]>()

  for (const event of events) {
    if (event.depth !== 0) continue
    seqs.set(event.id, event.seq)
    if (event.type === 'tool-called') seqs.set(event.callId, event.seq)
    if (event.type === 'agent-restarted') {
      restartedAt.set(event.agentId, event.seq)
      continue
    }
    if (event.type !== 'agent-ended') continue
    const noticeId = event.notice?.id
    if (!recordsLifecycle(event)) {
      if (noticeId !== undefined) copies.set(noticeId, [...(copies.get(noticeId) ?? []), event.id])
      continue
    }
    ended.set(event.agentId, event)
  }

  const anchors = new Map<string, ReadonlySet<string>>()
  for (const [agentId, ending] of ended) {
    if ((restartedAt.get(agentId) ?? -1) > ending.seq) continue
    const noticeId = ending.notice?.id
    const delivered = noticeId === undefined ? [] : (copies.get(noticeId) ?? [])
    anchors.set(agentId, new Set([ending.id, ...delivered]))
    endedSeqs.set(agentId, ending.seq)
  }
  return { anchors, seqs, endedSeqs }
}

function lastEndingKeysOf(entries: readonly TranscriptEntry[]): ReadonlyMap<string, string> {
  const keys = new Map<string, string>()
  for (const entry of entries) {
    const agentId = endingAgentIdOf(entry)
    if (agentId !== undefined) keys.set(agentId, entry.key)
  }
  return keys
}

function currentEndingOf(args: {
  entry: TranscriptEntry
  agentId: string
  endings: Endings
  lastKeys: ReadonlyMap<string, string>
}): boolean {
  const anchors = args.endings.anchors.get(args.agentId)
  if (anchors !== undefined) return anchors.has(eventIdOfEntryKey(args.entry.key))
  return args.lastKeys.get(args.agentId) === args.entry.key
}

const entrySeqOf = (
  entry: TranscriptEntry,
  seqs: ReadonlyMap<string, number>,
): number | undefined =>
  entry.kind === EEntryKind.ToolsRan
    ? seqs.get(entry.run.openedBy)
    : seqs.get(eventIdOfEntryKey(entry.key))

function spanOf(entry: TranscriptEntry): { first: number; last: number } | undefined {
  if (entry.kind === EEntryKind.TurnEnded) {
    const time = timeOf(entry.endedAt)
    return time === undefined ? undefined : { first: time, last: time }
  }
  if (entry.kind !== EEntryKind.ToolsRan) return undefined
  const times = entry.run.calls.flatMap((call) => {
    const start = timeOf(call.at)
    const end = timeOf(call.settledAt) ?? start
    return start === undefined || end === undefined ? [] : [{ start, end }]
  })
  if (times.length === 0) return undefined
  return {
    first: Math.min(...times.map((time) => time.start)),
    last: Math.max(...times.map((time) => time.end)),
  }
}

function laterOf(args: {
  token: Token
  at: number | undefined
  seq: number | undefined
  seqs: ReadonlyMap<string, number>
}): boolean | undefined {
  if (args.token.kind !== 'entry') return undefined
  const seq = entrySeqOf(args.token.entry, args.seqs)
  if (args.seq !== undefined && seq !== undefined) return seq > args.seq
  const span = spanOf(args.token.entry)
  if (span === undefined || args.at === undefined) return undefined
  if (span.first > args.at) return true
  if (span.last < args.at) return false
  return undefined
}

function insertLanded(args: {
  tokens: Token[]
  item: SpawnItem
  at: number | undefined
  seq: number | undefined
  seqs: ReadonlyMap<string, number>
}): void {
  let seenEarlier = false
  for (let index = 0; index < args.tokens.length; index += 1) {
    const token = args.tokens[index]
    if (token === undefined) break
    const later = laterOf({ token, at: args.at, seq: args.seq, seqs: args.seqs })
    if (later === false) {
      seenEarlier = true
      continue
    }
    if (later === true || seenEarlier) {
      args.tokens.splice(index, 0, { kind: 'spawn', item: args.item })
      return
    }
  }
  args.tokens.push({ kind: 'spawn', item: args.item })
}

const membersOfSpawn = (item: SpawnItem): CardMember => ({ kind: ECardMemberKind.Agent, item })

const membersOfShell = (shell: ShellCardItem): CardMember => ({
  kind: ECardMemberKind.Shell,
  item: shell,
})

function groupedOf(tokens: readonly Token[]): SpawnDisplayEntry[] {
  const entries: SpawnDisplayEntry[] = []
  let index = 0
  while (index < tokens.length) {
    const token = tokens[index]
    if (token === undefined) break
    if (token.kind === 'entry') {
      entries.push({ kind: ESpawnDisplayKind.Entry, key: token.key, entry: token.entry })
      index += 1
      continue
    }
    if (token.kind === 'shell') {
      entries.push({
        kind: ESpawnDisplayKind.Group,
        key: `spawn-group:${token.shell.id}`,
        members: [membersOfShell(token.shell)],
      })
      index += 1
      continue
    }
    const members: CardMember[] = [membersOfSpawn(token.item)]
    let next = index + 1
    while (next < tokens.length) {
      const candidate = tokens[next]
      if (candidate === undefined || candidate.kind !== 'spawn') break
      if (!sameSpawnGroup({ left: token.item.group, right: candidate.item.group })) break
      members.push(membersOfSpawn(candidate.item))
      next += 1
    }
    entries.push({
      kind: ESpawnDisplayKind.Group,
      key: `spawn-group:${token.item.agentId}`,
      members,
    })
    index = next
  }
  return entries
}

function dockDisplayOf(args: {
  docked: readonly SpawnItem[]
  shells: readonly ShellCardItem[]
}): SpawnDisplayEntry | undefined {
  const members: CardMember[] = [
    ...args.docked.map(membersOfSpawn),
    ...args.shells.map(membersOfShell),
  ]
  if (members.length === 0) return undefined
  return { kind: ESpawnDisplayKind.Group, key: DOCK_KEY, members }
}

function missingLandedOf(args: {
  landedIds: ReadonlySet<string>
  pool: ReadonlyMap<string, SpawnItem>
  placed: ReadonlySet<string>
}): SpawnItem[] {
  const missing: SpawnItem[] = []
  for (const agentId of args.landedIds) {
    if (args.placed.has(agentId)) continue
    const item = args.pool.get(agentId)
    if (item !== undefined) missing.push(item)
  }
  return missing.sort((left, right) => (timeOf(left.endedAt) ?? 0) - (timeOf(right.endedAt) ?? 0))
}

function landingOf(args: {
  entry: TranscriptEntry
  item: SpawnItem
  landedIds: ReadonlySet<string>
  endings: Endings
  lastKeys: ReadonlyMap<string, string>
}): { absorb: boolean; spawn: boolean } {
  const agentId = args.item.agentId
  if (
    !currentEndingOf({ entry: args.entry, agentId, endings: args.endings, lastKeys: args.lastKeys })
  ) {
    return { absorb: false, spawn: false }
  }
  const landed = args.landedIds.has(agentId)
  if (!landed && args.item.endedAt === undefined) return { absorb: false, spawn: false }
  return { absorb: true, spawn: landed }
}

export function spawnDisplayEntriesOf(args: {
  entries: readonly TranscriptEntry[]
  spawns: readonly SpawnItem[]
  events?: readonly RecordEvent[]
  docked?: readonly SpawnItem[]
  landedIds?: ReadonlySet<string>
  shells?: ShellCards
}): SpawnDisplayEntry[] {
  const pool = new Map(
    args.spawns
      .filter((spawn) => !isTeammateType(spawn.agentType))
      .map((spawn) => [spawn.agentId, spawn]),
  )
  const shells = args.shells ?? NO_SHELL_CARDS
  const landedIds = args.landedIds ?? new Set<string>()
  const endings = endingsOf(args.events)
  const lastKeys = lastEndingKeysOf(args.entries)
  const placed = new Set<string>()
  const tokens: Token[] = []

  for (const entry of args.entries) {
    if (entry.kind === EEntryKind.BackgroundShellEnded) {
      const shell = shells.landed.get(eventIdOfEntryKey(entry.key))
      if (shell !== undefined) {
        tokens.push({ kind: 'shell', shell })
        continue
      }
    }
    const agentId = endingAgentIdOf(entry)
    const item = agentId === undefined ? undefined : pool.get(agentId)
    if (agentId === undefined || item === undefined) {
      tokens.push({ kind: 'entry', key: entry.key, entry })
      continue
    }
    const landing = landingOf({ entry, item, landedIds, endings, lastKeys })
    if (!landing.absorb) {
      tokens.push({ kind: 'entry', key: entry.key, entry })
      continue
    }
    if (placed.has(agentId)) continue
    placed.add(agentId)
    if (landing.spawn) tokens.push({ kind: 'spawn', item })
  }

  for (const item of missingLandedOf({ landedIds, pool, placed })) {
    insertLanded({
      tokens,
      item,
      at: timeOf(item.endedAt),
      seq: endings.endedSeqs.get(item.agentId),
      seqs: endings.seqs,
    })
  }

  const displays = groupedOf(tokens)
  const dock = dockDisplayOf({ docked: args.docked ?? [], shells: shells.docked })
  if (dock !== undefined) displays.push(dock)
  return displays
}
