import { beforeEach, describe, expect, it } from 'bun:test'

import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { createDb } from '@dltech/atlas-db'
import { useTestDatabase } from '@dltech/atlas-db/testing'

import { offlinePodControlOf } from '../../testing/rig-pod-control'

const testDb = useTestDatabase()

const ROUTINE = { name: 'factory', prompt: 'run the factory', cron: '0 9 * * *', timezone: 'UTC' }

describe('the folder of a routine, asked for by a session', () => {
  let plane: ControlPlane
  let db: ReturnType<typeof createDb>
  const asked: { routineId: string; readOnly?: boolean | undefined }[] = []

  beforeEach(() => {
    db = createDb(testDb().pool)
    plane = new ControlPlane({ store: new PostgresControlStore(db) })
    asked.length = 0
  })

  const controlOf = () =>
    offlinePodControlOf({
      db,
      plane,
      routineFolders: (args) => {
        asked.push(args)
        return {
          endpoint: 'https://r2.test',
          region: 'auto',
          bucket: 'files',
          prefix: `routine-folders/${args.routineId}/`,
          accessKeyId: 'key',
          secretAccessKey: 'secret',
          sessionToken: 'token',
        }
      },
    }).routines

  const session = async (args: {
    name: string
    userId?: string
    projectId?: string | null
    routineId?: string
  }): Promise<string> => {
    const threadId = `thread-${args.name}`
    await plane.createSession({
      sessionId: `session-${args.name}`,
      userId: args.userId ?? 'user-1',
      projectId: args.projectId === undefined ? 'proj-1' : args.projectId,
      mainThreadId: threadId,
      ...(args.routineId === undefined ? {} : { routineId: args.routineId }),
    })
    return threadId
  }

  const routineOf = async (threadId: string): Promise<string> => {
    const routine = await controlOf().create({ threadId, stepKey: threadId, ...ROUTINE })
    return routine.routineId
  }

  it('gives another session of the project a read-only access to that folder', async () => {
    const threadId = await session({ name: 'reader' })
    const routineId = await routineOf(threadId)

    const folder = await controlOf().folder({ threadId, routineId })

    expect(folder).toMatchObject({
      own: false,
      access: { prefix: `routine-folders/${routineId}/` },
    })
    expect(asked).toEqual([{ routineId, readOnly: true }])
  })

  it('tells a run of the routine that the folder is its own', async () => {
    const routineId = await routineOf(await session({ name: 'maker' }))
    const threadId = await session({ name: 'run', routineId })

    expect(await controlOf().folder({ threadId, routineId })).toEqual({ own: true })
    expect(asked).toEqual([])
  })

  it('answers a routine of another project or user like one that does not exist', async () => {
    const threadId = await session({ name: 'reader' })
    const elsewhere = await routineOf(await session({ name: 'other', projectId: 'proj-2' }))
    const stranger = await routineOf(await session({ name: 'stranger', userId: 'user-2' }))

    for (const routineId of [elsewhere, stranger, 'no-such-routine']) {
      await expect(controlOf().folder({ threadId, routineId })).rejects.toThrow(
        new Error(`routine not found: ${routineId}`),
      )
    }
    expect(asked).toEqual([])
  })

  it('refuses a session without a project', async () => {
    const threadId = await session({ name: 'loose', projectId: null })

    await expect(controlOf().folder({ threadId, routineId: 'any' })).rejects.toThrow('project')
  })

  it('says so when this Atlas keeps no routine folders', async () => {
    const threadId = await session({ name: 'reader' })
    const routineId = await routineOf(threadId)
    const without = offlinePodControlOf({ db, plane }).routines

    await expect(without.folder({ threadId, routineId })).rejects.toThrow('no routine folders')
  })
})
