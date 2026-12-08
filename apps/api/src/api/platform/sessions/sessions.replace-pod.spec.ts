import { describe, expect, it } from 'bun:test'
import { setupSessionsService as setup } from './sessions.service.fixture'

const seed = async (args: { sandboxInstanceId: string | null }) => {
  const context = setup()
  const created = await context.service.create({ userId: 'user-a', projectId: 'proj-a' })
  await context.store.transact((tx) =>
    tx.setSandboxInstanceId({
      sessionId: created.sessionId,
      sandboxInstanceId: args.sandboxInstanceId,
    }),
  )
  const replace = () =>
    context.service.command({
      userId: 'user-a',
      sessionId: created.sessionId,
      name: 'replace-pod',
      args: { confirmed: true },
    })
  return { ...context, sessionId: created.sessionId, replace }
}

describe('SessionsService.command replace-pod', () => {
  it('dispatches one replace of the linked instance and posts nothing to the inbox', async () => {
    const { dispatcher, plane, sessionId, replace } = await seed({ sandboxInstanceId: 'i-old' })

    await replace()
    await replace()

    expect(dispatcher.dispatches).toEqual([
      {
        payload: { podSessionId: sessionId, instanceId: 'i-old' },
        idempotencyKey: `pod-replace:${sessionId}:i-old`,
      },
      {
        payload: { podSessionId: sessionId, instanceId: 'i-old' },
        idempotencyKey: `pod-replace:${sessionId}:i-old`,
      },
    ])
    expect(await plane.readInbox({ sessionId, afterId: 0, limit: 10 })).toEqual([])
  })

  it('answers without a dispatch when the session links no instance', async () => {
    const { dispatcher, replace } = await seed({ sandboxInstanceId: null })

    await replace()

    expect(dispatcher.dispatches).toEqual([])
  })

  it('refuses a call without the confirmation and dispatches nothing', async () => {
    const { dispatcher, service, sessionId } = await seed({ sandboxInstanceId: 'i-old' })

    await expect(
      service.command({ userId: 'user-a', sessionId, name: 'replace-pod', args: {} }),
    ).rejects.toThrow()
    expect(dispatcher.dispatches).toEqual([])
  })

  it('refuses an archived session', async () => {
    const { dispatcher, service, sessionId, replace } = await seed({ sandboxInstanceId: 'i-old' })
    await service.archive({ userId: 'user-a', sessionId, archived: true })
    dispatcher.dispatches.length = 0

    await expect(replace()).rejects.toThrow()
    expect(dispatcher.dispatches).toEqual([])
  })
})
