import { describe, expect, it } from 'bun:test'

import { EWorktreeExit } from '../../events/body'
import type { Event } from '../../events/envelope'
import {
  directoryOf,
  homeDirectoryOf,
  projectDirectoryAfter,
  UNKNOWN_PROJECT_DIRECTORY,
  type ProjectDirectory,
} from '../worktree'

const REPO = '/atlas/workspaces/repo'
const TREE = `${REPO}/.atlas/worktrees/dennis/x`

let nextSeq = 0

const event = (body: Record<string, unknown>): Event => {
  nextSeq += 1
  return {
    id: `evt_${nextSeq}`,
    seq: nextSeq,
    threadId: 'br_1',
    runId: 'run_1',
    depth: 0,
    at: '2026-08-31T12:00:00.000Z',
    ...body,
  } as Event
}

const said = (text: string) => event({ type: 'user-said', text })

const bornCloud = (cwd: string) =>
  event({ type: 'location-changed', from: 'host', to: 'cloud', cwd })

const entered = (path: string) => event({ type: 'worktree-entered', path, branch: 'dennis/x' })

const exited = (args: { path: string; returnTo?: string }) =>
  event({
    type: 'worktree-exited',
    path: args.path,
    action: EWorktreeExit.Keep,
    ...(args.returnTo === undefined ? {} : { returnTo: args.returnTo }),
  })

const moved = (path: string) => event({ type: 'directory-changed', path })

const walk = (events: readonly Event[]): ProjectDirectory =>
  events.reduce<ProjectDirectory>(
    (at, next) => projectDirectoryAfter({ at, event: next }),
    UNKNOWN_PROJECT_DIRECTORY,
  )

describe('walking a log for the directory it stands in', () => {
  it('knows nothing before the log says where it runs', () => {
    expect(directoryOf(walk([said('hello')]))).toBe('')
  })

  it('takes the directory a cloud birth recorded', () => {
    expect(directoryOf(walk([said('go up'), bornCloud(REPO)]))).toBe(REPO)
  })

  it('follows the session into a worktree and back out to where it came from', () => {
    const events = [bornCloud(REPO), entered(TREE), exited({ path: TREE, returnTo: REPO })]

    expect(events.map((_, index) => directoryOf(walk(events.slice(0, index + 1))))).toEqual([
      REPO,
      TREE,
      REPO,
    ])
  })

  it('takes a relocated directory as the new home', () => {
    expect(directoryOf(walk([bornCloud(REPO), moved('/elsewhere/repo')]))).toBe('/elsewhere/repo')
  })

  it('leaves the worktree when the session moves to another location', () => {
    const events = [bornCloud(REPO), entered(TREE), bornCloud('/atlas/workspaces/other')]

    expect(directoryOf(walk(events))).toBe('/atlas/workspaces/other')
  })

  it('forgets the home directory when a location change carries none', () => {
    const events = [
      bornCloud(REPO),
      entered(TREE),
      event({ type: 'location-changed', from: 'cloud', to: 'host' }),
    ]

    expect(directoryOf(walk(events))).toBe('')
    expect(walk(events).home).toBe(homeDirectoryOf({ events, launchDirectory: '' }))
  })
})
