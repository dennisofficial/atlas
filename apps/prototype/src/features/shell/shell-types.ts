export enum EAppNav {
  Threads = 'threads',
  Routines = 'routines',
  Factory = 'factory',
  Projects = 'projects',
}

export interface ShellDemoState {
  threadCardId?: string
  projectCardId?: string
  accountMenuOpen?: boolean
  archivedThreadIds?: string[]
  archivedBucketOpen?: boolean
  collapsed?: boolean
  polled?: boolean
}
