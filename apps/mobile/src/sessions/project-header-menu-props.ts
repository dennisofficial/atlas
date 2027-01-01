import type { ReactElement } from 'react'

export type TProjectHeaderMenuProps = {
  surface: string
  onReorder: () => void
  onChangePhoto: () => void
  onOpenArchive: () => void
  onOpenBacklog: () => void
  children: ReactElement
}

export const REORDER_PROJECTS_LABEL = 'Reorder projects'
export const REORDER_PROJECTS_SYMBOL = 'arrow.up.arrow.down'
export const CHANGE_PHOTO_LABEL = 'Change photo'
export const CHANGE_PHOTO_SYMBOL = 'photo'
export const PROJECT_ARCHIVE_LABEL = 'Archived'
export const PROJECT_ARCHIVE_SYMBOL = 'archivebox'
export const BACKLOG_LABEL = 'Backlog'
export const BACKLOG_SYMBOL = 'checklist'
