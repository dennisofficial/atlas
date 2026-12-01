export type TArchiveMenuItem = {
  label: string
  systemImage: 'archivebox' | 'tray.and.arrow.up'
}

export const archiveMenuItemOf = (archived: boolean): TArchiveMenuItem =>
  archived
    ? { label: 'Unarchive', systemImage: 'tray.and.arrow.up' }
    : { label: 'Archive', systemImage: 'archivebox' }
