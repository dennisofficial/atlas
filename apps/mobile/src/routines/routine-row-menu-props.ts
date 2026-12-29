import type { ReactElement } from 'react'

export type TRoutineRowMenuProps = {
  enabled: boolean
  finished: boolean
  onEdit: () => void
  onRunNow: () => void
  onToggleEnabled: () => void
  onDelete: () => void
  children: ReactElement
}
