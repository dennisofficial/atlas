import { confirmDestructive } from '../settings/confirm'

export const DELETE_ROUTINE_MESSAGE =
  'The routine stops running and its schedule is removed. Its past sessions stay.'

export const confirmDeleteRoutine = ({
  name,
  onConfirm,
}: {
  name: string
  onConfirm: () => void
}): void =>
  confirmDestructive({
    title: `Delete ${name}?`,
    message: DELETE_ROUTINE_MESSAGE,
    confirmLabel: 'Delete',
    onConfirm,
  })
