import type { TerminalRow } from '@dltech/atlas-protocol'
import { MAX_TERMINALS } from '@dltech/atlas-protocol'
import { ETerminalConnection } from '@dltech/atlas-ui/ai/terminal-states'

export enum ETerminalTabState {
  Opening = 'opening',
  Open = 'open',
  Ended = 'ended',
  Failed = 'failed',
}

export enum ETerminalOp {
  Open = 'open',
  Write = 'write',
  Resize = 'resize',
  Stream = 'stream',
}

export type TerminalProblem = { op: ETerminalOp; message: string }

export type TerminalTab = {
  row: TerminalRow
  state: ETerminalTabState
  cwd: string | undefined
}

export type TerminalSnapshot = {
  tabs: readonly TerminalTab[]
  activeId: string | undefined
  loaded: boolean
  link: ETerminalConnection
  problem: TerminalProblem | undefined
}

export const EMPTY_TERMINALS: TerminalSnapshot = {
  tabs: [],
  activeId: undefined,
  loaded: false,
  link: ETerminalConnection.Connecting,
  problem: undefined,
}

const RETRY_BASE_MS = 1000
const RETRY_CEILING_MS = 15_000

export const retryDelayMs = (attempt: number): number =>
  Math.min(RETRY_CEILING_MS, RETRY_BASE_MS * 2 ** Math.max(0, attempt))

export const tabStateOf = (row: TerminalRow): ETerminalTabState => {
  if (row.state === 'ended') return ETerminalTabState.Ended
  if (row.state === 'opening') return ETerminalTabState.Opening
  return ETerminalTabState.Open
}

export const isLiveTab = (tab: TerminalTab): boolean =>
  tab.state === ETerminalTabState.Opening || tab.state === ETerminalTabState.Open

export const liveCount = (snapshot: TerminalSnapshot): number =>
  snapshot.tabs.filter(isLiveTab).length

export const canOpen = (snapshot: TerminalSnapshot): boolean => liveCount(snapshot) < MAX_TERMINALS

export const activeTab = (snapshot: TerminalSnapshot): TerminalTab | undefined =>
  snapshot.tabs.find((tab) => tab.row.terminalId === snapshot.activeId)

const pickActive = (args: {
  tabs: readonly TerminalTab[]
  activeId: string | undefined
}): string | undefined => {
  const { tabs, activeId } = args
  if (activeId !== undefined && tabs.some((tab) => tab.row.terminalId === activeId)) return activeId
  const live = tabs.find(isLiveTab)
  return (live ?? tabs[tabs.length - 1])?.row.terminalId
}

export function withRows(args: {
  snapshot: TerminalSnapshot
  rows: readonly TerminalRow[]
  cwdOf?: (terminalId: string) => string | undefined
}): TerminalSnapshot {
  const { snapshot, rows, cwdOf } = args
  const cwdById = new Map(snapshot.tabs.map((tab) => [tab.row.terminalId, tab.cwd]))
  const tabs = rows.map((row) => ({
    row,
    state: tabStateOf(row),
    cwd: cwdOf?.(row.terminalId) ?? cwdById.get(row.terminalId),
  }))
  return {
    ...snapshot,
    tabs,
    activeId: pickActive({ tabs, activeId: snapshot.activeId }),
    loaded: true,
  }
}

export const selectTab = (snapshot: TerminalSnapshot, terminalId: string): TerminalSnapshot =>
  snapshot.tabs.some((tab) => tab.row.terminalId === terminalId)
    ? { ...snapshot, activeId: terminalId }
    : snapshot

export function closeTab(snapshot: TerminalSnapshot, terminalId: string): TerminalSnapshot {
  const tabs = snapshot.tabs.filter((tab) => tab.row.terminalId !== terminalId)
  return {
    ...snapshot,
    tabs,
    activeId: pickActive({ tabs, activeId: snapshot.activeId }),
  }
}

export const applyExit = (
  snapshot: TerminalSnapshot,
  frame: { terminalId: string; exitCode: number | null; signal: string | null },
): TerminalSnapshot => ({
  ...snapshot,
  tabs: snapshot.tabs.map((tab) =>
    tab.row.terminalId === frame.terminalId
      ? {
          ...tab,
          state: ETerminalTabState.Ended,
          row: {
            ...tab.row,
            state: 'ended',
            exitCode: frame.exitCode,
            signal: frame.signal,
            endedReason: 'exited',
            endedAt: Date.now(),
          },
        }
      : tab,
  ),
})

export const applyLost = (snapshot: TerminalSnapshot, terminalId: string): TerminalSnapshot => ({
  ...snapshot,
  tabs: snapshot.tabs.map((tab) =>
    tab.row.terminalId === terminalId
      ? {
          ...tab,
          state: ETerminalTabState.Ended,
          row: {
            ...tab.row,
            state: 'ended',
            exitCode: null,
            signal: null,
            endedReason: 'pod-slept',
            endedAt: Date.now(),
          },
        }
      : tab,
  ),
})

export const withLink = (
  snapshot: TerminalSnapshot,
  link: ETerminalConnection,
): TerminalSnapshot => (snapshot.link === link ? snapshot : { ...snapshot, link })

const sameProblem = (a: TerminalProblem | undefined, b: TerminalProblem | undefined): boolean =>
  a === b || (a !== undefined && b !== undefined && a.op === b.op && a.message === b.message)

export const withProblem = (
  snapshot: TerminalSnapshot,
  problem: TerminalProblem | undefined,
): TerminalSnapshot =>
  sameProblem(snapshot.problem, problem) ? snapshot : { ...snapshot, problem }

export const cursorOf = (cursors: ReadonlyMap<string, number>, terminalId: string): number =>
  cursors.get(terminalId) ?? 0

export const advanceCursor = (
  cursors: Map<string, number>,
  terminalId: string,
  offset: number,
): void => {
  if (offset > cursorOf(cursors, terminalId)) cursors.set(terminalId, offset)
}

export const outputSliceOf = (args: {
  offset: number
  data: Uint8Array
  cursor: number
}): Uint8Array | undefined => {
  const skip = Math.max(0, args.cursor - args.offset)
  return skip < args.data.length ? args.data.subarray(skip) : undefined
}

export const tabLabelOf = (row: TerminalRow): string => `Terminal ${row.ordinal}`

export const exitLabelOf = (row: TerminalRow): string => {
  if (row.endedReason === 'pod-slept') return 'went down with the pod'
  if (row.exitCode !== null) return `exit ${row.exitCode}`
  if (row.signal !== null) return row.signal
  return 'ended'
}

export const shellStateOf = (tab: TerminalTab): string => {
  if (tab.state === ETerminalTabState.Open) return 'running'
  if (tab.state === ETerminalTabState.Opening) return 'opening'
  if (tab.state === ETerminalTabState.Failed) return 'failed'
  return exitLabelOf(tab.row)
}

export const renameTab = (
  snapshot: TerminalSnapshot,
  terminalId: string,
  name: string,
): TerminalSnapshot => ({
  ...snapshot,
  tabs: snapshot.tabs.map((tab) =>
    tab.row.terminalId === terminalId ? { ...tab, row: { ...tab.row, name } } : tab,
  ),
})
