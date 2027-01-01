export enum EBacklogState {
  Found = 'found',
  InProgress = 'in progress',
  InReview = 'in review',
  Dropped = 'dropped',
}

export interface BacklogQuestion {
  number: number
  title: string
  question: string
  why: string
  options: readonly string[]
  recommended: string
  asker: string
}

export interface BacklogRowItem {
  number: number
  title: string
  state: EBacklogState
  meta: string
}

export const BACKLOG_QUESTIONS: readonly BacklogQuestion[] = [
  {
    number: 6,
    title: 'Old snapshot tables fill the disk',
    question: 'Can I delete snapshots older than 30 days?',
    why: 'Nothing has read a snapshot older than 9 days since October. A deletion cannot be undone.',
    options: ['Delete them', 'Keep them, but move them to cold storage', 'Leave them as they are'],
    recommended: 'Delete them',
    asker: 'Test health sweep, 1 January',
  },
]

export const BACKLOG_OPEN: readonly BacklogRowItem[] = [
  {
    number: 1,
    title: 'Session list spec waits on a real clock',
    state: EBacklogState.Found,
    meta: 'Test health sweep',
  },
  {
    number: 2,
    title: 'The exporter has no caller left',
    state: EBacklogState.InProgress,
    meta: 'Remove the unused exporter',
  },
  {
    number: 3,
    title: 'Two packages parse repository names in their own way',
    state: EBacklogState.InReview,
    meta: 'acme/app#412',
  },
]

export const BACKLOG_CLOSED: readonly BacklogRowItem[] = [
  {
    number: 5,
    title: 'Delete the legacy colour tokens',
    state: EBacklogState.Dropped,
    meta: 'The iOS widgets still read them',
  },
]
