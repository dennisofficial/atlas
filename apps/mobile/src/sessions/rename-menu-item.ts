export type TRenameMenuItem = {
  label: string
  systemImage: 'pencil'
}

export const renameMenuItemOf = (): TRenameMenuItem => ({ label: 'Rename', systemImage: 'pencil' })
