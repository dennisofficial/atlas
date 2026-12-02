import { archiveMenuItemOf } from './archive-menu-item'
import { detailsMenuItemOf } from './details-menu-item'
import { renameMenuItemOf } from './rename-menu-item'

export enum ESessionRowAction {
  Details = 'details',
  Rename = 'rename',
  Archive = 'archive',
  Unarchive = 'unarchive',
}

export type TSessionRowAction = {
  name: ESessionRowAction
  label: string
}

export type TSessionRowActions = {
  actions: TSessionRowAction[]
  run: (name: string) => void
}

export const sessionRowActionsOf = ({
  archived,
  onDetails,
  onRename,
  onArchive,
}: {
  archived: boolean
  onDetails?: () => void
  onRename?: () => void
  onArchive?: () => void
}): TSessionRowActions => {
  const actions: TSessionRowAction[] = []
  if (onDetails !== undefined) {
    actions.push({ name: ESessionRowAction.Details, label: detailsMenuItemOf().label })
  }
  if (onRename !== undefined) {
    actions.push({ name: ESessionRowAction.Rename, label: renameMenuItemOf().label })
  }
  if (onArchive !== undefined) {
    actions.push({
      name: archived ? ESessionRowAction.Unarchive : ESessionRowAction.Archive,
      label: archiveMenuItemOf(archived).label,
    })
  }
  const run = (name: string): void => {
    const action = actions.find((candidate) => candidate.name === name)
    if (action === undefined) return
    if (action.name === ESessionRowAction.Details) {
      onDetails?.()
      return
    }
    if (action.name === ESessionRowAction.Rename) {
      onRename?.()
      return
    }
    onArchive?.()
  }
  return { actions, run }
}
