import { expect, it } from 'bun:test'

import { useTestDatabase } from '@dltech/atlas-db/testing'

import { ControlPlane } from '../src/control-plane'
import { PostgresControlStore, softDeleteArchivedSessionsIn } from '../src/postgres'
import { createSessionParams } from '../src/testing/conformance/support'

const testDb = useTestDatabase()

const GRACE_MS = 24 * 60 * 60 * 1_000
const NOW = new Date('2026-11-03T12:00:00.000Z')
const CUTOFF = new Date(NOW.getTime() - GRACE_MS)
const hoursBefore = (hours: number): Date => new Date(NOW.getTime() - hours * 60 * 60 * 1_000)

const planeOf = (): ControlPlane =>
  new ControlPlane({ store: new PostgresControlStore(testDb().db) })

const seedSessions = async (ids: readonly string[]): Promise<void> => {
  const plane = planeOf()
  for (const id of ids) {
    await plane.createSession(createSessionParams({ sessionId: id, mainThreadId: `thr-${id}` }))
  }
}

const setArchived = async (args: {
  ids: readonly string[]
  archivedAt: Date
  deletedAt?: Date | undefined
}): Promise<void> => {
  await testDb()
    .db.orm.public.Session.where((session) => session.id.in([...args.ids]))
    .updateAndCount({
      archivedAt: args.archivedAt,
      ...(args.deletedAt === undefined ? {} : { deletedAt: args.deletedAt }),
    })
}

const deletedAtOf = async (sessionId: string): Promise<Date | null> =>
  (await testDb().db.orm.public.Session.where({ id: sessionId }).select('deletedAt').first())
    ?.deletedAt ?? null

it('surfaces deletedAt and keeps a soft-deleted session out of every listing', async () => {
  await seedSessions(['kept', 'gone'])
  const plane = planeOf()
  await setArchived({ ids: ['gone'], archivedAt: hoursBefore(30), deletedAt: NOW })

  expect((await plane.readSession({ sessionId: 'gone' }))?.deletedAt).toBe(NOW.toISOString())
  expect((await plane.readSession({ sessionId: 'kept' }))?.deletedAt).toBeNull()
  expect(
    (await plane.listSessions({ userId: 'user-1', limit: 10 })).map((row) => row.sessionId),
  ).toEqual(['kept'])
  expect(
    (await plane.listSessionDigests({ userId: 'user-1', limit: 10 })).map((row) => row.sessionId),
  ).toEqual(['kept'])
})

it('soft-deletes only the sessions archived past the cutoff and not deleted yet', async () => {
  await seedSessions(['old', 'fresh', 'already'])
  await setArchived({ ids: ['old'], archivedAt: hoursBefore(30) })
  await setArchived({ ids: ['fresh'], archivedAt: hoursBefore(1) })
  await setArchived({ ids: ['already'], archivedAt: hoursBefore(30), deletedAt: CUTOFF })

  const softDeleted = await testDb().db.transaction((tx) =>
    softDeleteArchivedSessionsIn({ tx, cutoff: CUTOFF, at: NOW }),
  )

  expect(softDeleted).toBe(1)
  expect(await deletedAtOf('old')).toEqual(NOW)
  expect(await deletedAtOf('fresh')).toBeNull()
  expect(await deletedAtOf('already')).toEqual(CUTOFF)
})

it('skips an archived session while a teammate on its pod is still unarchived', async () => {
  await seedSessions(['lead', 'teammate', 'solo'])
  await testDb().db.orm.public.Session.where({ id: 'teammate' }).updateAndCount({
    podSessionId: 'lead',
  })
  await setArchived({ ids: ['lead', 'solo'], archivedAt: hoursBefore(30) })

  const softDeleted = await testDb().db.transaction((tx) =>
    softDeleteArchivedSessionsIn({ tx, cutoff: CUTOFF, at: NOW }),
  )

  expect(softDeleted).toBe(1)
  expect(await deletedAtOf('lead')).toBeNull()
  expect(await deletedAtOf('solo')).toEqual(NOW)
})

it('skips an archived teammate while the session that owns its pod is unarchived', async () => {
  await seedSessions(['root', 'peer'])
  await testDb().db.orm.public.Session.where({ id: 'peer' }).updateAndCount({
    podSessionId: 'root',
  })
  await setArchived({ ids: ['peer'], archivedAt: hoursBefore(30) })

  const softDeleted = await testDb().db.transaction((tx) =>
    softDeleteArchivedSessionsIn({ tx, cutoff: CUTOFF, at: NOW }),
  )

  expect(softDeleted).toBe(0)
  expect(await deletedAtOf('peer')).toBeNull()
})

it('leaves an unarchived session alone whatever its age', async () => {
  await seedSessions(['live'])

  const softDeleted = await testDb().db.transaction((tx) =>
    softDeleteArchivedSessionsIn({ tx, cutoff: CUTOFF, at: NOW }),
  )

  expect(softDeleted).toBe(0)
  expect(await deletedAtOf('live')).toBeNull()
})

const sessionOf = (sessionId: string) =>
  testDb()
    .db.orm.public.Session.where({ id: sessionId })
    .select(
      'archivedAt',
      'deletedAt',
      'sandboxInstanceId',
      'sandboxStatus',
      'sandboxStatusAt',
      'podParkedAt',
      'podRetiredAt',
    )
    .first()

const publishPod = async (args: {
  sessionId: string
  fields: {
    sandboxInstanceId?: string | null
    sandboxStatus?: string | null
    sandboxStatusAt?: Date | null
    podParkedAt?: Date | null
    podRetiredAt?: Date | null
    podSessionId?: string | null
  }
}): Promise<void> => {
  await testDb().db.orm.public.Session.where({ id: args.sessionId }).updateAndCount(args.fields)
}

it('restores an archived session with the nested descendants the cascade archived and clears their deletedAt', async () => {
  await seedSessions(['root', 'other'])
  const plane = planeOf()
  await plane.spawnPeer({
    spawnerSessionId: 'root',
    sessionId: 'leaf',
    mainThreadId: 'thr-leaf',
    title: 'Leaf session',
  })
  await setArchived({ ids: ['root', 'leaf', 'other'], archivedAt: hoursBefore(30), deletedAt: NOW })

  const restored = await plane.setSessionArchived({ sessionId: 'root', archivedAt: null })

  expect(restored).toEqual(['leaf'])
  expect(await sessionOf('root')).toMatchObject({ archivedAt: null, deletedAt: null })
  expect(await sessionOf('leaf')).toMatchObject({ archivedAt: null, deletedAt: null })
  expect(await deletedAtOf('other')).toEqual(NOW)
})

it('restores a retired pod and queues its context restore', async () => {
  await seedSessions(['cold', 'warm'])
  const plane = planeOf()
  await publishPod({
    sessionId: 'cold',
    fields: {
      sandboxInstanceId: 'inst-cold',
      sandboxStatus: 'deleted',
      sandboxStatusAt: NOW,
      podParkedAt: NOW,
      podRetiredAt: NOW,
    },
  })
  await publishPod({
    sessionId: 'warm',
    fields: {
      sandboxInstanceId: 'inst-warm',
      sandboxStatus: 'sleeping',
      sandboxStatusAt: NOW,
    },
  })
  await setArchived({ ids: ['cold'], archivedAt: hoursBefore(30), deletedAt: NOW })
  await setArchived({ ids: ['warm'], archivedAt: hoursBefore(1) })

  await plane.setSessionArchived({ sessionId: 'cold', archivedAt: null })
  await plane.setSessionArchived({ sessionId: 'warm', archivedAt: null })

  expect(await sessionOf('cold')).toMatchObject({
    archivedAt: null,
    deletedAt: null,
    sandboxInstanceId: null,
    sandboxStatus: null,
    sandboxStatusAt: null,
    podParkedAt: null,
    podRetiredAt: null,
  })
  expect(await plane.readContextRestorePending({ sessionId: 'cold' })).toBeDefined()
  expect(await sessionOf('warm')).toMatchObject({
    archivedAt: null,
    sandboxInstanceId: 'inst-warm',
    sandboxStatus: 'sleeping',
    sandboxStatusAt: NOW,
  })
  expect(await plane.readContextRestorePending({ sessionId: 'warm' })).toBeUndefined()
})

it('leaves the pod link alone while a teammate on the same pod is still live', async () => {
  await seedSessions(['owner', 'mate'])
  const plane = planeOf()
  await publishPod({ sessionId: 'mate', fields: { podSessionId: 'owner' } })
  await publishPod({
    sessionId: 'mate',
    fields: { sandboxInstanceId: 'inst-shared', sandboxStatus: 'deleted', sandboxStatusAt: NOW },
  })
  await setArchived({ ids: ['mate'], archivedAt: hoursBefore(30), deletedAt: NOW })

  await plane.setSessionArchived({ sessionId: 'mate', archivedAt: null })

  expect(await sessionOf('mate')).toMatchObject({
    archivedAt: null,
    deletedAt: null,
    sandboxInstanceId: 'inst-shared',
    sandboxStatus: 'deleted',
  })
  expect(await plane.readContextRestorePending({ sessionId: 'mate' })).toBeUndefined()
})

it('keeps the pod link while an archived teammate on the pod still holds the instance', async () => {
  await seedSessions(['owner', 'mate'])
  const plane = planeOf()
  await publishPod({ sessionId: 'mate', fields: { podSessionId: 'owner' } })
  await publishPod({
    sessionId: 'mate',
    fields: {
      sandboxInstanceId: 'inst-shared',
      sandboxStatus: 'deleted',
      sandboxStatusAt: NOW,
      podSessionId: 'owner',
    },
  })
  await publishPod({
    sessionId: 'owner',
    fields: { sandboxInstanceId: 'inst-shared', sandboxStatus: 'sleeping', sandboxStatusAt: NOW },
  })
  await setArchived({ ids: ['owner'], archivedAt: hoursBefore(1) })
  await setArchived({ ids: ['mate'], archivedAt: hoursBefore(30), deletedAt: NOW })

  await plane.setSessionArchived({ sessionId: 'mate', archivedAt: null })

  expect(await sessionOf('mate')).toMatchObject({
    sandboxInstanceId: 'inst-shared',
    sandboxStatus: 'deleted',
  })
  expect(await plane.readContextRestorePending({ sessionId: 'mate' })).toBeUndefined()
})

it('resets the pod link once the only teammate on the pod has forgotten its own', async () => {
  await seedSessions(['owner', 'mate'])
  const plane = planeOf()
  await publishPod({ sessionId: 'mate', fields: { podSessionId: 'owner' } })
  await publishPod({
    sessionId: 'mate',
    fields: { sandboxStatus: 'sleeping', sandboxStatusAt: NOW, podSessionId: 'owner' },
  })
  await setArchived({ ids: ['owner'], archivedAt: hoursBefore(30), deletedAt: NOW })
  await setArchived({ ids: ['mate'], archivedAt: hoursBefore(30), deletedAt: NOW })

  await plane.setSessionArchived({ sessionId: 'mate', archivedAt: null })

  expect(await sessionOf('mate')).toMatchObject({
    sandboxInstanceId: null,
    sandboxStatus: null,
  })
  expect(await plane.readContextRestorePending({ sessionId: 'mate' })).toBeDefined()
})

it('leaves a live session untouched when it is asked to restore it', async () => {
  await seedSessions(['live'])
  const plane = planeOf()
  await publishPod({
    sessionId: 'live',
    fields: { sandboxInstanceId: 'inst-live', sandboxStatus: 'running', sandboxStatusAt: NOW },
  })

  expect(await plane.setSessionArchived({ sessionId: 'live', archivedAt: null })).toEqual([])

  expect(await sessionOf('live')).toMatchObject({
    archivedAt: null,
    deletedAt: null,
    sandboxInstanceId: 'inst-live',
    sandboxStatus: 'running',
  })
  expect(await plane.readContextRestorePending({ sessionId: 'live' })).toBeUndefined()
})
