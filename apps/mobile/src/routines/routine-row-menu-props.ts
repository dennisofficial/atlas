import type { ReactElement } from 'react'

export type TRoutineRowMenuProps = {
  enabled: boolean
  onRunNow: () => void
  onToggleEnabled: () => void
  onDelete: () => void
  children: ReactElement
}
