import { expect, it } from 'bun:test'
import { NotFoundException } from '@nestjs/common'
import { sessionListInputSchema, sessionListOutputSchema } from '@dltech/atlas-protocol'
import { setupSessionsService } from './sessions.service.fixture'

const userId = 'user-a'
const projectId = 'proj-a'
const seedArchive = async () => {
  const context = setupSessionsService()
  const { service, store } = context
  const { sessionId } = await service.create({ userId, projectId, title: 'Release notes' })
  const session = { userId, sessionId }
  await service.post({ ...session, text: 'Follow up with Devon' })
  await service.archive({ ...session, archived: true })
  store.softDeleteSession(sessionId)
  return { ...context, session }
}

it('includes expired chats only in explicit archive pages and owner lookups', async () => {
  const { service, session } = await seedArchive()
  const { sessionId } = session
  const { sessionId: another } = await service.create({ userId, title: 'Devon' })
  await service.archive({ userId, sessionId: another, archived: true })
  await service.create({ userId, projectId, title: 'Devon' })
  const args = { userId, archivedOnly: true, search: 'devon' }
  const result = sessionListOutputSchema.parse(await service.list({ ...args, projectId }))
  expect(result.sessions).toHaveLength(1)
  expect(result.sessions[0]).toMatchObject({
    sessionId,
    sandboxRemoved: true,
    excerpt: 'Follow up with Devon',
  })
  const first = (await service.list({ ...args, limit: 1 })).sessions[0]
  if (!first) throw new Error('missing first page')
  const cursor = { createdAt: first.createdAt, sessionId: first.sessionId }
  const next = sessionListInputSchema.parse({
    after: cursor,
    archivedOnly: true,
    search: 'devon',
    limit: 1,
  })
  const second = (await service.list({ userId, ...next })).sessions[0]
  expect([first.sessionId, second?.sessionId].sort()).toEqual([sessionId, another].sort())
  expect((await service.list({ userId })).sessions.some((row) => row.sessionId === sessionId)).toBe(
    false,
  )
  expect((await service.list({ ...args, userId: 'user-b' })).sessions).toEqual([])
  expect((await service.list({ ...session, userId: 'user-b' })).sessions).toEqual([])
  expect((await service.list(session)).sessions).toMatchObject([
    { sessionId, sandboxRemoved: true },
  ])
})

it('keeps the excerpt of a titled chat in the archive and in a single lookup', async () => {
  const { service, session } = await seedArchive()
  const excerpt = { sessionId: session.sessionId, excerpt: 'Follow up with Devon' }
  expect((await service.list({ userId, archivedOnly: true })).sessions).toMatchObject([excerpt])
  expect((await service.list(session)).sessions).toMatchObject([excerpt])
})

it('lets only the owner read an expired transcript without waking it and resume it in place', async () => {
  const { service, session, dispatcher } = await seedArchive()
  const foreign = { ...session, userId: 'user-b' }
  await expect(service.events(foreign)).rejects.toBeInstanceOf(NotFoundException)
  await expect(service.archive({ ...foreign, archived: false })).rejects.toBeInstanceOf(
    NotFoundException,
  )
  await expect(service.post({ ...session, text: 'more' })).rejects.toBeInstanceOf(NotFoundException)
  const before = dispatcher.dispatches.length
  expect(await service.events(session)).toEqual({ events: [] })
  await service.status(session)
  await service.archive({ ...session, archived: false })
  expect(dispatcher.dispatches).toHaveLength(before)
  expect((await service.list({ userId })).sessions).toMatchObject([
    { sessionId: session.sessionId, archivedAt: null },
  ])
  expect((await service.list({ userId, archivedOnly: true })).sessions).toEqual([])
  expect((await service.post({ ...session, text: 'more' })).inboxId).toBeGreaterThan(1)
})
