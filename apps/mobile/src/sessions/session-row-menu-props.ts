import type { ReactElement } from 'react'

export type TSessionRowMenuProps = {
  surface: string
  archived: boolean
  onArchive: () => void
  onDetails: () => void
  onRename: () => void
  children: ReactElement
}
