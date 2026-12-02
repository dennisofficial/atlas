import { projectDirectoryOfState, type LoopState } from '@dltech/atlas-core'

export const currentDirectoryOf = (args: {
  state: LoopState
  launchDirectory?: string | undefined
}): string | undefined =>
  args.launchDirectory === undefined
    ? (args.state.worktree?.path ?? args.state.home)
    : projectDirectoryOfState({ state: args.state, launchDirectory: args.launchDirectory })

type DirectoryDraft =
  | { type: 'worktree-entered'; path: string }
  | { type: 'directory-changed'; path: string }
  | { type: 'location-changed'; cwd?: string | undefined }
  | { type: 'worktree-exited'; returnTo?: string | undefined }

const isDirectoryDraft = (draft: { type: string }): draft is DirectoryDraft =>
  draft.type === 'worktree-entered' ||
  draft.type === 'directory-changed' ||
  draft.type === 'location-changed' ||
  draft.type === 'worktree-exited'

export const directoryAfter = (args: {
  directory: string | undefined
  drafts: readonly { type: string }[]
}): string | undefined =>
  args.drafts.reduce<string | undefined>((directory, draft) => {
    if (!isDirectoryDraft(draft)) return directory
    if (draft.type === 'worktree-entered' || draft.type === 'directory-changed') return draft.path
    if (draft.type === 'location-changed') return draft.cwd ?? directory
    return draft.returnTo ?? directory
  }, args.directory)
