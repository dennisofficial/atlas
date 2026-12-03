import type { EventDraft } from '../events/body'
import type { Event } from '../events/envelope'
import { EExecutionLocation } from '../execution/location'

export type ActiveWorktree = {
  path: string
  branch: string
  base: string | undefined
  adopted: boolean
}

const activeFrom = (body: {
  path: string
  branch: string
  base?: string | undefined
  adopted?: boolean | undefined
}): ActiveWorktree => ({
  path: body.path,
  branch: body.branch,
  base: body.base,
  adopted: body.adopted === true,
})

export function activeWorktreeOf(events: readonly Event[]): ActiveWorktree | undefined {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event?.type === 'worktree-exited') return undefined
    if (event?.type === 'directory-changed') return undefined
    if (event?.type === 'location-changed') return undefined
    if (event?.type === 'worktree-entered') return activeFrom(event)
  }

  return undefined
}

export function activeWorktreeAfter(args: {
  drafts: readonly EventDraft[]
  active: ActiveWorktree | undefined
}): ActiveWorktree | undefined {
  for (let index = args.drafts.length - 1; index >= 0; index -= 1) {
    const draft = args.drafts[index]
    if (draft?.type === 'worktree-exited') return undefined
    if (draft?.type === 'directory-changed') return undefined
    if (draft?.type === 'location-changed') return undefined
    if (draft?.type === 'worktree-entered') return activeFrom(draft)
  }

  return args.active
}

export function currentLocationOf(events: readonly Event[]): EExecutionLocation {
  let location = EExecutionLocation.Host
  for (const event of events) {
    if (event.type === 'location-changed') location = event.to
  }
  return location
}

export function homeDirectoryOf(args: {
  events: readonly Event[]
  launchDirectory: string
}): string {
  let project = projectDirectoryFrom(args.launchDirectory)
  for (const event of args.events) project = projectDirectoryAfter({ at: project, event })
  return project.home
}

export function homeDirectoryAfter(args: { drafts: readonly EventDraft[]; home: string }): string {
  let home = args.home
  for (const draft of args.drafts) {
    if (draft.type === 'location-changed' && draft.cwd !== undefined) home = draft.cwd
    if (draft.type === 'worktree-exited' && draft.returnTo !== undefined) home = draft.returnTo
    if (draft.type === 'directory-changed') home = draft.path
  }
  return home
}

export function repoOf(args: {
  events: readonly Event[]
  launchRepo: string | null
}): string | null {
  for (let index = args.events.length - 1; index >= 0; index -= 1) {
    const event = args.events[index]
    if (event?.type === 'location-changed') return args.launchRepo
    if (event?.type === 'directory-changed' && event.repo !== undefined) return event.repo
  }
  return args.launchRepo
}

export function projectDirectoryOf(args: {
  events: readonly Event[]
  launchDirectory: string
}): string {
  return activeWorktreeOf(args.events)?.path ?? homeDirectoryOf(args)
}

export type ProjectDirectory = { launch: string; home: string; worktree: string | undefined }

export const projectDirectoryFrom = (launchDirectory: string): ProjectDirectory => ({
  launch: launchDirectory,
  home: launchDirectory,
  worktree: undefined,
})

export const UNKNOWN_PROJECT_DIRECTORY: ProjectDirectory = projectDirectoryFrom('')

export const directoryOf = (project: ProjectDirectory): string => project.worktree ?? project.home

export function projectDirectoryAfter(args: {
  at: ProjectDirectory
  event: Event
}): ProjectDirectory {
  const { at, event } = args
  if (event.type === 'worktree-entered') return { ...at, worktree: event.path }
  if (event.type === 'worktree-exited') {
    return { ...at, home: event.returnTo ?? at.home, worktree: undefined }
  }
  if (event.type === 'directory-changed') return { ...at, home: event.path, worktree: undefined }
  if (event.type === 'location-changed') {
    return { ...at, home: event.cwd ?? at.launch, worktree: undefined }
  }
  return at
}

export type BornCloudGitIdentity = {
  remoteUrl: string
  branch: string
  cwd: string | undefined
}

/**
 * The git identity a cloud birth recorded on its `location-changed`, or null when the thread is local
 * (or reached the cloud before the identity rode the event). A later transition back to local clears it,
 * so only the latest move decides. Worktree moves after the latest move to cloud override the
 * recorded branch and directory — the sandbox's session usually enters a worktree after arrival,
 * and the marker is a snapshot of the moment before that happened.
 */
export function bornCloudWorkspaceOf(events: readonly Event[]): BornCloudGitIdentity | null {
  let anchor = -1
  for (let index = events.length - 1; index >= 0; index -= 1) {
    if (events[index]?.type !== 'location-changed') continue
    anchor = index
    break
  }
  if (anchor === -1) return null

  const birth = events[anchor]
  if (birth?.type !== 'location-changed') return null
  if (birth.to !== EExecutionLocation.Cloud) return null
  if (birth.remoteUrl == null || birth.branch == null) return null

  let branch = birth.branch
  let cwd = birth.cwd
  for (const event of events.slice(anchor + 1)) {
    if (event.type === 'worktree-entered') {
      branch = event.branch
      cwd = event.path
      continue
    }
    if (event.type === 'worktree-exited') {
      branch = birth.branch
      cwd = event.returnTo ?? birth.cwd
    }
  }

  return { remoteUrl: birth.remoteUrl, branch, cwd }
}
