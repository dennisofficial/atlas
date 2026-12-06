import type { ReactElement } from 'react'

export type TProjectHeaderMenuProps = {
  onReorder: () => void
  onChangePhoto: () => void
  children: ReactElement
}

export const REORDER_PROJECTS_LABEL = 'Reorder projects'
export const REORDER_PROJECTS_SYMBOL = 'arrow.up.arrow.down'
export const CHANGE_PHOTO_LABEL = 'Change photo'
export const CHANGE_PHOTO_SYMBOL = 'photo'
