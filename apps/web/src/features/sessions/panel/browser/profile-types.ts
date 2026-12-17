export type BrowserLink = { url: string; title: string; at: number }
export type BrowserProfile = { id: string; name: string }
export type SitePermission = { origin: string; permission: string; allowed: boolean }

export enum EDownloadState {
  Progressing = 'progressing',
  Paused = 'paused',
  Interrupted = 'interrupted',
  Cancelled = 'cancelled',
  Completed = 'completed',
}

export enum EDownloadAction {
  Pause = 'pause',
  Resume = 'resume',
  Cancel = 'cancel',
  Remove = 'remove',
  Reveal = 'reveal',
}

export type BrowserDownload = {
  id: string
  name: string
  state: EDownloadState
  path?: string
  received: number
  total: number
  startedAt: number
  canResume: boolean
}

export type ProfileSnapshot = {
  profiles: BrowserProfile[]
  profileId: string
  defaultId?: string
  bookmarks: BrowserLink[]
  history: BrowserLink[]
  downloads: BrowserDownload[]
  permissions: SitePermission[]
}

export type ProfileAction =
  | { kind: 'create' | 'rename'; name: string }
  | { kind: 'assign' | 'select'; id: string }
  | { kind: 'permission'; origin: string; permission: string; allowed: boolean | null }
  | { kind: 'download'; id: string; action: EDownloadAction }
  | { kind: 'bookmark'; url: string; title: string }
  | { kind: 'unbookmark' | 'forget'; url: string }
  | { kind: 'clearHistory' }

export type ProfileControls = ProfileSnapshot & {
  scopeName: string
  busy: boolean
  act: (action: ProfileAction) => Promise<boolean>
}
