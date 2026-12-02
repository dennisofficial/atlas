import { EChangeFileStatus, type ChangedFile, type SessionViewOutput } from '@dltech/atlas-protocol'
import {
  type CheckoutChanges,
  checkoutOptionsOf,
  currentWorktreePathOf,
  defaultCheckoutIdOf,
  snapshotLabel,
} from '@dltech/atlas-session-details'

import { fileNameOf } from './context-model'

const NO_CHECKOUT_VIEW: SessionViewOutput['checkouts'] = { repos: [], primary: null }

export type TChangeFileRow = {
  key: string
  path: string
  title: string
  meta: string | undefined
  status: EChangeFileStatus
  added: number
  removed: number
}

export type TChangeGroup = {
  checkoutId: string
  label: string | undefined
  snapshot: string
  rows: readonly TChangeFileRow[]
}

export type TChangesSection = {
  files: number
  added: number
  removed: number
  showLabels: boolean
  groups: readonly TChangeGroup[]
}

const directoryOf = (path: string): string | undefined => {
  const index = path.lastIndexOf('/')
  return index <= 0 ? undefined : path.slice(0, index)
}

export const changeFileRowOf = (file: ChangedFile): TChangeFileRow => ({
  key: file.path,
  path: file.path,
  title: fileNameOf(file.path),
  meta:
    file.oldPath === null || file.oldPath === file.path
      ? directoryOf(file.path)
      : `renamed from ${file.oldPath}`,
  status: file.status,
  added: file.additions,
  removed: file.deletions,
})

const orderedOptionsOf = (args: {
  options: ReturnType<typeof checkoutOptionsOf>
  currentWorktreePath: string | undefined
}): ReturnType<typeof checkoutOptionsOf> => {
  const shownId = defaultCheckoutIdOf({
    options: args.options,
    currentWorktreePath: args.currentWorktreePath,
  })
  const shown = args.options.find((option) => option.id === shownId)
  if (shown === undefined) return args.options
  return [shown, ...args.options.filter((option) => option.id !== shown.id)]
}

export const changesSectionOf = (args: {
  checkouts: readonly CheckoutChanges[]
  viewCheckouts?: SessionViewOutput['checkouts'] | undefined
  live: boolean
  now: number
}): TChangesSection => {
  const viewCheckouts = args.viewCheckouts ?? NO_CHECKOUT_VIEW
  const options = checkoutOptionsOf({ checkouts: args.checkouts, view: viewCheckouts })
  const currentWorktreePath = currentWorktreePathOf(viewCheckouts)
  const showLabels = options.length > 1
  const groups = orderedOptionsOf({ options, currentWorktreePath }).flatMap((option) => {
    const checkout = args.checkouts.find((row) => row.checkoutId === option.id)
    if (checkout === undefined || checkout.files.length === 0) return []
    return [
      {
        checkoutId: checkout.checkoutId,
        label: showLabels ? option.label : undefined,
        snapshot: snapshotLabel({ updatedAt: checkout.updatedAt, live: args.live, now: args.now }),
        rows: checkout.files.map(changeFileRowOf),
      },
    ]
  })
  const rows = groups.flatMap((group) => group.rows)
  return {
    files: rows.length,
    added: rows.reduce((sum, row) => sum + row.added, 0),
    removed: rows.reduce((sum, row) => sum + row.removed, 0),
    showLabels,
    groups,
  }
}

export const changesFailureTextOf = (args: { message: string; unavailable: boolean }): string =>
  args.unavailable ? 'Change storage is unavailable' : args.message
