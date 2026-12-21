import type { EExecutionLocation, LinkedPullRequest, RepoTrackingNotice } from '@dltech/atlas-core'
import type { ECloudSandboxState } from './thread-badges'
import { EThreadFocus, noticeIdOf, type ThreadPullRequest } from './thread-polling'

export const UNTITLED_LABEL = 'untitled'

export type ThreadListing = {
  id: string
  title?: string | undefined
  updatedAt: string
  agent?: { spawnedBy: string; type: string } | undefined
  worktree?: { path: string; branch: string } | undefined
  pullRequests?: readonly LinkedPullRequest[] | undefined
  executionLocation?: EExecutionLocation | undefined
}

export type ThreadChip = { label: string; ground: string; ink: string }

export type ThreadRow = {
  threadId: string
  label: string
  titled: boolean
  updatedAt: string
  active: boolean
  worktree?: { path: string; branch: string } | undefined
  pullRequests?: readonly LinkedPullRequest[] | undefined
  pullRequest?: ThreadPullRequest | undefined
  chips?: readonly ThreadChip[] | undefined
  groupKey?: string | undefined
  location?: EExecutionLocation | undefined
  sandbox?: ECloudSandboxState | undefined
}

export type ThreadGroup = {
  key: string
  label: string
  unreadCount: number
  rowCount: number
  firstThreadId: string
  repos?: readonly string[] | undefined
  notice?: RepoTrackingNotice | undefined
}

export type ThreadsState = {
  rows: readonly ThreadRow[]
  groups?: readonly ThreadGroup[] | undefined
  flatRows?: readonly ThreadRow[] | undefined
  index: number
  query: string
  loading: boolean
  failure: string | null
  openedAt: number
  focus?: EThreadFocus | undefined
  actionIndex?: number | undefined
}

const MINUTE_MS = 60_000

const HOUR_MS = 60 * MINUTE_MS

const DAY_MS = 24 * HOUR_MS

const WEEK_MS = 7 * DAY_MS

export function threadAge(args: { updatedAt: string; now: number }): string {
  const at = new Date(args.updatedAt).getTime()
  if (Number.isNaN(at)) return ''

  const elapsed = Math.max(0, args.now - at)
  if (elapsed < MINUTE_MS) return 'just now'
  if (elapsed < HOUR_MS) return `${Math.floor(elapsed / MINUTE_MS)}m ago`
  if (elapsed < DAY_MS) return `${Math.floor(elapsed / HOUR_MS)}h ago`
  if (elapsed < WEEK_MS) return `${Math.floor(elapsed / DAY_MS)}d ago`

  return new Date(at).toISOString().slice(0, 10)
}

/**
 * A supervised thread is Atlas's own work, not a conversation the operator started, so it is
 * reached from the sidebar of whoever spawned it rather than from this listing.
 */
export function threadRows(args: {
  threads: readonly ThreadListing[]
  activeThreadId: string
}): readonly ThreadRow[] {
  return args.threads
    .filter((thread) => thread.agent === undefined || thread.id === args.activeThreadId)
    .map((thread) => ({
      threadId: thread.id,
      label: thread.title === undefined || thread.title.length === 0 ? thread.id : thread.title,
      titled: thread.title !== undefined && thread.title.length > 0,
      updatedAt: thread.updatedAt,
      active: thread.id === args.activeThreadId,
      ...(thread.worktree === undefined ? {} : { worktree: thread.worktree }),
      ...(thread.pullRequests === undefined ? {} : { pullRequests: thread.pullRequests }),
      ...(thread.executionLocation === undefined ? {} : { location: thread.executionLocation }),
    }))
}

export function loadingThreads(args: { now: number }): ThreadsState {
  return {
    rows: [],
    index: 0,
    query: '',
    loading: true,
    failure: null,
    openedAt: args.now,
    focus: EThreadFocus.Rows,
    actionIndex: 0,
  }
}

const clamped = (args: { value: number; count: number }): number =>
  Math.min(Math.max(0, args.value), Math.max(0, args.count - 1))

export function matchingThreads(state: ThreadsState): readonly ThreadRow[] {
  const asked = state.query.trim().toLowerCase()
  if (asked.length === 0) return state.rows

  return (state.flatRows ?? state.rows).filter(
    (row) => row.label.toLowerCase().includes(asked) || row.threadId.toLowerCase().includes(asked),
  )
}

export function withThreads(args: {
  state: ThreadsState
  rows: readonly ThreadRow[]
}): ThreadsState {
  const active = args.rows.findIndex((row) => row.active)
  const next = { ...args.state, rows: args.rows, loading: false, failure: null }

  return { ...next, index: clamped({ value: active, count: matchingThreads(next).length }) }
}

/**
 * Badges land after the rows do — the listing is a local read, a pull request is a network call —
 * so they attach in a second pass keyed by thread. Rows a badge says nothing about keep their
 * identity, and the selection is untouched because the row count cannot change here.
 */
export function withChips(args: {
  state: ThreadsState
  chips: ReadonlyMap<string, readonly ThreadChip[]>
}): ThreadsState {
  if (args.chips.size === 0) return args.state

  const chipped = (rows: readonly ThreadRow[]): readonly ThreadRow[] =>
    rows.map((row) => {
      const chips = args.chips.get(row.threadId)
      return chips === undefined || chips.length === 0 ? row : { ...row, chips }
    })

  return {
    ...args.state,
    rows: chipped(args.state.rows),
    ...(args.state.flatRows === undefined ? {} : { flatRows: chipped(args.state.flatRows) }),
  }
}

/**
 * Sandbox liveness lands the way badges do: one batch read after the listing, keyed by thread, so
 * the picker never pays a network call per row per render. A thread the read says nothing about
 * keeps its identity, and the selection is untouched because the row count cannot change here.
 */
export function withSandboxStates(args: {
  state: ThreadsState
  states: ReadonlyMap<string, ECloudSandboxState>
}): ThreadsState {
  if (args.states.size === 0) return args.state

  return {
    ...args.state,
    rows: args.state.rows.map((row) => {
      const sandbox = args.states.get(row.threadId)
      return sandbox === undefined ? row : { ...row, sandbox }
    }),
  }
}

const CHIP_PAD = 2

const CHIP_GAP = 2

const chipCells = (chip: ThreadChip): number => chip.label.length + CHIP_PAD

const rowOf = (chips: readonly ThreadChip[]): number =>
  chips.reduce((total, chip, index) => total + chipCells(chip) + (index === 0 ? 0 : CHIP_GAP), 0)

const overflowCells = (count: number): number => `+${count}`.length + CHIP_PAD

/**
 * As many chips as the row can hold, then a `+N` counting the rest. The counter stands in for
 * chips the width denied, so it must fit where they could not: it is tried at every cut rather
 * than assumed.
 */
export function visibleChips(args: { chips: readonly ThreadChip[]; cells: number }): {
  shown: readonly ThreadChip[]
  overflow: number
} {
  const { chips, cells } = args
  if (rowOf(chips) <= cells) return { shown: chips, overflow: 0 }

  for (let keep = chips.length - 1; keep >= 0; keep -= 1) {
    const shown = chips.slice(0, keep)
    const gap = shown.length === 0 ? 0 : CHIP_GAP
    if (rowOf(shown) + gap + overflowCells(chips.length - keep) <= cells) {
      return { shown, overflow: chips.length - keep }
    }
  }

  return { shown: [], overflow: chips.length }
}

export function failedToList(args: { state: ThreadsState; reason: string }): ThreadsState {
  return { ...args.state, loading: false, failure: args.reason }
}

export function moveSelection(args: { state: ThreadsState; delta: number }): ThreadsState {
  const count = matchingThreads(args.state).length
  if (count === 0) return args.state

  return {
    ...args.state,
    index: clamped({ value: args.state.index + Math.trunc(args.delta), count }),
  }
}

export const selectedThread = (state: ThreadsState): ThreadRow | undefined =>
  matchingThreads(state)[state.index]

export const shownGroups = (state: ThreadsState): readonly ThreadGroup[] =>
  state.query.trim().length === 0 ? (state.groups ?? []) : []

export function noticeOfThread(args: {
  state: ThreadsState
  threadId: string
}): RepoTrackingNotice | undefined {
  const row =
    args.state.rows.find((entry) => entry.threadId === args.threadId) ??
    args.state.flatRows?.find((entry) => entry.threadId === args.threadId)
  if (row?.groupKey === undefined) return undefined
  return shownGroups(args.state).find((group) => group.key === row.groupKey)?.notice
}

export function selectedNotice(state: ThreadsState): RepoTrackingNotice | undefined {
  const row = selectedThread(state)
  return row === undefined ? undefined : noticeOfThread({ state, threadId: row.threadId })
}

export function withQuery(args: { state: ThreadsState; query: string }): ThreadsState {
  const next = { ...args.state, query: args.query, index: 0, failure: null }
  if (next.focus !== EThreadFocus.Notice) return next
  return selectedNotice(next) === undefined
    ? { ...next, focus: EThreadFocus.Rows, actionIndex: 0 }
    : next
}

export function scrollTargetOf(args: { state: ThreadsState }): string | undefined {
  const row = selectedThread(args.state)
  if (args.state.focus === EThreadFocus.Notice) {
    const group = shownGroups(args.state).find(
      (entry) => entry.notice !== undefined && entry.key === row?.groupKey,
    )
    if (group !== undefined) return noticeIdOf(group.key)
  }
  return row?.threadId
}
