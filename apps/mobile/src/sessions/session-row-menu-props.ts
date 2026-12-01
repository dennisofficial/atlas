import type { ReactElement } from 'react'

export type TSessionRowMenuProps = {
  archived: boolean
  onArchive: () => void
  children: ReactElement
}
