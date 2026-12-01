import { EShellStatus } from '@dltech/atlas-core'
import type { ShellRow } from '@dltech/atlas-plugin-shells/core'
import { lastShellLineOf } from '@dltech/atlas-session-details'

export enum EShellTone {
  Running = 'running',
  AwaitingInput = 'awaiting-input',
  Failed = 'failed',
  Settled = 'settled',
}

export const NO_OUTPUT_TEXT = 'No output yet'

export type ShellRowView = {
  key: string
  shellId: string
  name: string
  command: string
  meta: string | undefined
  tone: EShellTone
  tail: string
}

export const shellToneOf = (row: Pick<ShellRow, 'status' | 'awaitingInput'>): EShellTone => {
  if (row.awaitingInput) return EShellTone.AwaitingInput
  if (row.status === EShellStatus.Running) return EShellTone.Running
  if (row.status === EShellStatus.Killed || row.status === EShellStatus.Overflowed) {
    return EShellTone.Failed
  }
  return EShellTone.Settled
}

export const shellRowViewOf = (args: {
  row: ShellRow
  tails: Readonly<Record<string, string>>
}): ShellRowView => {
  const { row, tails } = args
  const tail = tails[row.shellId] ?? ''
  return {
    key: row.shellId,
    shellId: row.shellId,
    name: row.name,
    command: row.command,
    meta: lastShellLineOf(tail),
    tone: shellToneOf(row),
    tail,
  }
}

export const shellOutputTextOf = (tail: string | undefined): string =>
  tail === undefined || tail === '' ? NO_OUTPUT_TEXT : tail
