import { db } from '@dltech/atlas-db'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import { PG_PROJECTS_CHANGED_CHANNEL, projectsChangedOfPayload } from '@dltech/atlas-protocol'
import { afterEach, beforeEach, describe, expect, it, vi } from 'bun:test'
import type { GithubService } from '@dltech/atlas-github'
import type { ProjectSave } from '@dltech/atlas-wire'
import { NotFoundException } from '@nestjs/common'
import pg from 'pg'
import { fakeProjectPhotos } from './project-photos.fixture'
import { notifyProjectsChanged } from './projects-move'
import { ProjectsService } from './projects.service'

const USER_A = 'user-a'
const USER_B = 'user-b'
const BARRIER_USER = 'barrier'

type ProjectIds = { first: string; second: string; third: string }

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const input = (name: string): ProjectSave => ({
  name,
  repo: `a/${name}`,
  baseBranch: 'main',
  additionalRepos: [],
})

describe('ProjectsService move', () => {
  const database = useTestDatabase()
  const clients: pg.Client[] = []
  let service: ProjectsService

  const connect = async (): Promise<pg.Client> => {
    const client = new pg.Client(database().url)
    clients.push(client)
    await client.connect()
    return client
  }

  const listen = async (): Promise<{ settled: () => Promise<string[]> }> => {
    const client = await connect()
    await client.query(`LISTEN ${PG_PROJECTS_CHANGED_CHANNEL}`)
    const users: string[] = []
    let reached: (() => void) | null = null
    client.on('notification', (message) => {
      const change =
        message.payload === undefined ? undefined : projectsChangedOfPayload(message.payload)
      if (change === undefined) return
      if (change.userId === BARRIER_USER) {
        reached?.()
        reached = null
        return
      }
      users.push(change.userId)
    })
    return {
      settled: async () => {
        const arrived = new Promise<void>((resolve) => {
          reached = resolve
        })
        await client.query('SELECT pg_notify($1, $2)', [
          PG_PROJECTS_CHANGED_CHANNEL,
          JSON.stringify({ userId: BARRIER_USER }),
        ])
        await arrived
        return users
      },
    }
  }

  const threeFor = async (userId: string): Promise<ProjectIds> => {
    const first = await service.create({ userId, input: input('first') })
    const second = await service.create({ userId, input: input('second') })
    const third = await service.create({ userId, input: input('third') })
    return { first: first.id, second: second.id, third: third.id }
  }

  const positionsOf = async (userId: string): Promise<Record<string, number>> => {
    const rows = await db.orm.public.Project.select('id', 'sidebarPosition')
      .where({ ownerUserId: userId })
      .all()
    return Object.fromEntries(rows.map((row) => [row.id, row.sidebarPosition]))
  }

  const idsOf = (projects: { id: string }[]): string[] => projects.map((project) => project.id)

  const waitForLockWait = async (args: { holder: pg.Client }): Promise<boolean> => {
    const deadline = Date.now() + 5_000
    while (Date.now() < deadline) {
      const waiting = await args.holder.query<{ waiting: number }>(
        "SELECT count(*)::int AS waiting FROM pg_locks WHERE locktype = 'advisory' AND NOT granted",
      )
      const row = waiting.rows[0]
      if (row !== undefined && row.waiting > 0) return true
      await pause(10)
    }
    return false
  }

  beforeEach(async () => {
    for (const id of [USER_A, USER_B]) await seedUser({ db: database().db, id })
    const github = { findToken: vi.fn(async () => undefined) }
    service = new ProjectsService(github as unknown as GithubService, fakeProjectPhotos())
  })

  afterEach(async () => {
    for (const client of clients.splice(0)) await client.end().catch(() => undefined)
  })

  it('reorders and notifies the mover once, after the transaction commits', async () => {
    const { first, second, third } = await threeFor(USER_A)
    const changes = await listen()

    const order = await service.move({ userId: USER_A, projectId: third, beforeProjectId: null })

    expect(idsOf(order)).toEqual([second, first, third])
    expect(await changes.settled()).toEqual([USER_A])
  })

  it('sends nothing when the move settles the order it already had', async () => {
    const { first, second, third } = await threeFor(USER_A)
    await service.move({ userId: USER_A, projectId: third, beforeProjectId: null })
    const changes = await listen()

    const order = await service.move({
      userId: USER_A,
      projectId: first,
      beforeProjectId: third,
    })

    expect(idsOf(order)).toEqual([second, first, third])
    expect(await changes.settled()).toEqual([])
  })

  it('leaves a fresh order untouched when the last project moves to the end', async () => {
    const { first, second, third } = await threeFor(USER_A)
    const before = await positionsOf(USER_A)
    const changes = await listen()

    const order = await service.move({ userId: USER_A, projectId: first, beforeProjectId: null })

    expect(idsOf(order)).toEqual([third, second, first])
    expect(await changes.settled()).toEqual([])
    expect(await positionsOf(USER_A)).toEqual(before)
    expect(Object.values(before).some((position) => position < 0)).toBe(true)
  })

  it('notifies the mover and no other owner', async () => {
    const { second, first, third } = await threeFor(USER_A)
    const theirs = await threeFor(USER_B)
    const changes = await listen()

    await service.move({ userId: USER_A, projectId: third, beforeProjectId: null })
    await service.move({ userId: USER_B, projectId: theirs.third, beforeProjectId: null })

    expect(await changes.settled()).toEqual([USER_A, USER_B])
    expect(idsOf(await service.list({ userId: USER_A }))).toEqual([second, first, third])
    expect(idsOf(await service.list({ userId: USER_B }))).toEqual([
      theirs.second,
      theirs.first,
      theirs.third,
    ])
  })

  it('sends nothing when the move refuses a project the caller does not own', async () => {
    const { first } = await threeFor(USER_A)
    const changes = await listen()

    await expect(
      service.move({ userId: USER_B, projectId: first, beforeProjectId: null }),
    ).rejects.toBeInstanceOf(NotFoundException)

    expect(await changes.settled()).toEqual([])
  })

  it('sends nothing when the transaction rolls back', async () => {
    const changes = await listen()

    await expect(
      db.transaction(async (tx) => {
        await notifyProjectsChanged({ tx, userId: USER_A })
        throw new Error('rolled back')
      }),
    ).rejects.toThrow('rolled back')

    expect(await changes.settled()).toEqual([])
  })

  it('waits for the owner order lock before reading positions', async () => {
    const { first, second, third } = await threeFor(USER_A)
    const holder = await connect()
    await holder.query('BEGIN')
    await holder.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
      `project-order:${USER_A}`,
    ])
    let settled = false

    const moving = service
      .move({ userId: USER_A, projectId: first, beforeProjectId: third })
      .then((order) => {
        settled = true
        return order
      })
    expect(await waitForLockWait({ holder })).toBe(true)
    expect(settled).toBe(false)

    await holder.query('COMMIT')
    expect(idsOf(await moving)).toEqual([first, third, second])

    const positions = Object.values(await positionsOf(USER_A))
    expect(new Set(positions).size).toBe(positions.length)
  })
})
