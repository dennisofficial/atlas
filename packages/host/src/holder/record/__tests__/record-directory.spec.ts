import { describe, expect, it } from 'bun:test'

import {
  EWorktreeExit,
  chainEvents,
  loopStateOf,
  toRunId,
  toThreadId,
  toLoopEvent,
  type RecordEventBody,
  type LogHead,
} from '@dltech/atlas-core'

import { currentDirectoryOf } from '../record-directory'

const THREAD = toThreadId('thread-1')
const AT = '2026-12-01T12:00:00.000Z'
const NO_HEAD = { seq: 0, hash: '' } as LogHead
const TREE = { type: 'worktree-entered', path: '/work/tree', branch: 'dennis/tree' } as const

const directoryOf = (
  bodies: readonly RecordEventBody[],
  launchDirectory: string,
): string | undefined => {
  const events = chainEvents({
    threadId: THREAD,
    runId: toRunId('run-1'),
    epoch: 1,
    at: AT,
    bodies: [...bodies],
    from: NO_HEAD,
  })
  const loopEvents = events.flatMap((event) => {
    const loop = toLoopEvent({ event })
    return loop === undefined ? [] : [loop]
  })
  return currentDirectoryOf({ state: loopStateOf({ events: loopEvents }), launchDirectory })
}

describe('currentDirectoryOf', () => {
  it('answers the launch directory of a record that never moved', () => {
    expect(directoryOf([], '/home')).toBe('/home')
  })

  it('answers the worktree the record entered', () => {
    expect(directoryOf([TREE], '/home')).toBe('/work/tree')
  })

  it('answers where the worktree exited to', () => {
    expect(
      directoryOf(
        [
          TREE,
          {
            type: 'worktree-exited',
            path: '/work/tree',
            action: EWorktreeExit.Keep,
            returnTo: '/home/project',
          },
        ],
        '/home',
      ),
    ).toBe('/home/project')
  })

  it('answers the directory the project moved to', () => {
    expect(directoryOf([TREE, { type: 'directory-changed', path: '/elsewhere' }], '/home')).toBe(
      '/elsewhere',
    )
  })
})
