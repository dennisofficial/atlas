import type { ReactElement } from 'react'

export type TSessionRowMenuProps = {
  archived: boolean
  onArchive: () => void
  onDetails: () => void
  onRename: () => void
  children: ReactElement
}
