import { toThreadId } from '@dltech/atlas-core'
import { LogPort, type LogEntry } from '@dltech/atlas-observability'
import { describe, expect, it } from 'bun:test'

import type { AccessRows, AccessSource } from '../../config/access-rows'
import { accessHook } from '../access-hook'
import { ACCESS_KEY, ACCESS_SLOT, accessNoticeOf } from '../access-notice'
import { EProjectFileState, type ProjectFileOutcome } from '../project-files'

const THREAD_ID = toThreadId('thread-access')

const ROWS: AccessRows = {
  group: null,
  userGrants: [{ id: 'grant-1', name: 'Personal', instruction: '' }],
  groupGrants: [],
  projectGrants: [],
  userSecrets: [{ name: 'API_KEY', grantId: 'grant-1' }],
  groupSecrets: [],
  projectSecrets: [],
  userFiles: [],
  groupFiles: [],
  projectFiles: [],
}

class RecordingLog extends LogPort {
  readonly entries: LogEntry[] = []

  record(entry: LogEntry): void {
    this.entries.push(entry)
  }
}

const sourceOf = (read: AccessSource['read']): AccessSource => ({ read })

const runOf = async (hook: ReturnType<typeof accessHook>) =>
  await hook.run({ threadId: THREAD_ID, projectDirectory: '/w' })

describe('accessHook', () => {
  it('returns one current access notice for the session scope it was given', async () => {
    const seen: { userId: string; projectId: string | null }[] = []
    const hook = accessHook({
      source: sourceOf(async (args) => {
        seen.push(args)
        return ROWS
      }),
      userId: 'user-1',
      projectId: 'project-1',
    })

    const outcome = await runOf(hook)

    expect(seen).toEqual([{ userId: 'user-1', projectId: 'project-1' }])
    expect(outcome).toEqual({
      drafts: [
        {
          type: 'context-loaded',
          slot: ACCESS_SLOT,
          key: ACCESS_KEY,
          content: accessNoticeOf({ rows: ROWS }),
        },
      ],
    })
  })

  it('reads the latest mount outcomes on every turn', async () => {
    const rows: AccessRows = {
      ...ROWS,
      userFiles: [{ path: 'README.md', grantId: 'grant-1' }],
    }
    let mounted: readonly ProjectFileOutcome[] = []
    const hook = accessHook({
      source: sourceOf(async () => rows),
      userId: 'user-1',
      projectId: null,
      mounted: () => mounted,
    })

    const before = await runOf(hook)
    mounted = [{ path: 'README.md', state: EProjectFileState.SkippedTracked }]
    const after = await runOf(hook)

    expect(JSON.stringify(before)).not.toContain('git tracks them')
    expect(JSON.stringify(after)).toContain('because git tracks them: README.md')
  })

  it('returns no draft and logs once when the read fails, so the previous notice stays current', async () => {
    const log = new RecordingLog()
    const hook = accessHook({
      source: sourceOf(async () => {
        throw new Error('database is unreachable')
      }),
      userId: 'user-1',
      projectId: null,
      log,
    })

    const outcome = await runOf(hook)

    expect(outcome).toEqual({})
    expect(log.entries).toHaveLength(1)
    expect(log.entries[0]).toMatchObject({
      source: 'runtime.access',
      error: 'database is unreachable',
    })
  })

  it('starts the read when prepared and gives the same outcome when run', async () => {
    let reads = 0
    const hook = accessHook({
      source: sourceOf(async () => {
        reads += 1
        return ROWS
      }),
      userId: 'user-1',
      projectId: 'project-1',
    })
    const turn = { threadId: THREAD_ID, projectDirectory: '/w' }

    const run = hook.prepare?.(turn)

    expect(reads).toBe(1)
    expect(await run?.(turn)).toEqual(await hook.run(turn))
    expect(reads).toBe(2)
  })

  it('logs once and returns no draft when a prepared read fails', async () => {
    const log = new RecordingLog()
    const hook = accessHook({
      source: sourceOf(async () => {
        throw new Error('database is unreachable')
      }),
      userId: 'user-1',
      projectId: null,
      log,
    })
    const turn = { threadId: THREAD_ID, projectDirectory: '/w' }

    const outcome = await hook.prepare?.(turn)?.(turn)

    expect(outcome).toEqual({})
    expect(log.entries).toHaveLength(1)
  })
})
