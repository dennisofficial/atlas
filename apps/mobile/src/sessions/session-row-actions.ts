import { archiveMenuItemOf } from './archive-menu-item'
import { renameMenuItemOf } from './rename-menu-item'

export enum ESessionRowAction {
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
  onRename,
  onArchive,
}: {
  archived: boolean
  onRename?: () => void
  onArchive?: () => void
}): TSessionRowActions => {
  const actions: TSessionRowAction[] = []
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
    if (action.name === ESessionRowAction.Rename) {
      onRename?.()
      return
    }
    onArchive?.()
  }
  return { actions, run }
}
