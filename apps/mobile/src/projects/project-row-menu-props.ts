import type { ReactElement } from 'react'

export type TProjectRowMenuProps = {
  onNewSession: () => void
  onSettings: () => void
  onOpenArchive: () => void
  onOpenBacklog: () => void
  children: ReactElement
}
