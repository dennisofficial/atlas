import { describe, expect, it, mock } from 'bun:test'
import { INBOX_KIND_WAKE_RETRY, START_HOLD_MS } from '@dltech/atlas-core'
import { setupSessionsService as setup } from './sessions.service.fixture'

const FAILED_START = 'The operation timed out before the instance was ready.'

const failStartOf = async (args: {
  plane: ReturnType<typeof setup>['plane']
  sessionId: string
}): Promise<void> => {
  await args.plane.setSandboxInstanceId({ sessionId: args.sessionId, sandboxInstanceId: 'inst-1' })
  await args.plane.setSandboxStatus({
    sandboxInstanceId: 'inst-1',
    status: 'waking',
    reason: FAILED_START,
    at: '2026-11-03T11:00:00.000Z',
  })
}

const wakeRetriesOf = async (args: {
  plane: ReturnType<typeof setup>['plane']
  sessionId: string
}) =>
  (await args.plane.readInbox({ sessionId: args.sessionId, afterId: 0, limit: 100 })).filter(
    (entry) => entry.kind === INBOX_KIND_WAKE_RETRY,
  )

const liveHolderOf = (args: {
  plane: ReturnType<typeof setup>['plane']
  sessionId: string
}): { revoke: ReturnType<typeof mock> } => {
  const revoke = mock(async () => true)
  args.plane.currentLease = (async () => ({
    lease: { sessionId: args.sessionId, epoch: 1, holderHostId: 7, wantsHolder: false },
    live: true,
  })) as unknown as typeof args.plane.currentLease
  args.plane.revoke = revoke as unknown as typeof args.plane.revoke
  return { revoke }
}

describe('SessionsService.wake', () => {
  it('asks the claim loop for a holder on a parked session', async () => {
    const { plane, service } = setup()
    const created = await service.create({ userId: 'user-a', projectId: 'proj-a' })

    expect(await service.wake({ userId: 'user-a', sessionId: created.sessionId })).toEqual({
      state: 'waking',
    })
    const { lease } = await plane.currentLease({ sessionId: created.sessionId })
    expect(lease.wantsHolder).toBe(true)
  })

  it('clears the park record, so the started pod is not slept by the stop it outran', async () => {
    const { plane, service } = setup()
    const created = await service.create({ userId: 'user-a', projectId: 'proj-a' })
    await plane.parkPod({ sessionId: created.sessionId })

    await service.wake({ userId: 'user-a', sessionId: created.sessionId })

    expect((await plane.readSession({ sessionId: created.sessionId }))?.podParkedAt).toBeNull()
  })

  it('does nothing when a live holder is already elsewhere', async () => {
    const { plane, service } = setup()
    const created = await service.create({ userId: 'user-a', projectId: 'proj-a' })
    const revoke = mock(async () => true)
    plane.currentLease = (async () => ({
      lease: { sessionId: created.sessionId, epoch: 1, holderHostId: 7, wantsHolder: false },
      live: true,
    })) as unknown as typeof plane.currentLease
    plane.revoke = revoke as unknown as typeof plane.revoke

    expect(await service.wake({ userId: 'user-a', sessionId: created.sessionId })).toEqual({
      state: 'elsewhere',
    })
    expect(revoke).not.toHaveBeenCalled()
  })

  it('asks for a holder when the lease names a dead holder', async () => {
    const { plane, service } = setup()
    const created = await service.create({ userId: 'user-a', projectId: 'proj-a' })
    const revoke = mock(async () => true)
    plane.currentLease = (async () => ({
      lease: { sessionId: created.sessionId, epoch: 1, holderHostId: 7, wantsHolder: false },
      live: false,
    })) as unknown as typeof plane.currentLease
    plane.revoke = revoke as unknown as typeof plane.revoke

    expect(await service.wake({ userId: 'user-a', sessionId: created.sessionId })).toEqual({
      state: 'waking',
    })
    expect(revoke).toHaveBeenCalledWith({
      sessionId: created.sessionId,
      wantsHolder: true,
      holdUntil: expect.any(String),
    })
  })

  it('holds the lease it asks for until five minutes from the press', async () => {
    const { plane, service } = setup()
    const created = await service.create({ userId: 'user-a', projectId: 'proj-a' })

    await service.wake({ userId: 'user-a', sessionId: created.sessionId })

    const { lease } = await plane.currentLease({ sessionId: created.sessionId })
    const heldMs = Date.parse(lease.holdUntil ?? '') - Date.now()
    expect(heldMs).toBeGreaterThan(START_HOLD_MS - 5_000)
    expect(heldMs).toBeLessThanOrEqual(START_HOLD_MS)
  })

  it('refuses another user', async () => {
    const { service } = setup()
    const created = await service.create({ userId: 'user-a', projectId: 'proj-a' })
    await expect(service.wake({ userId: 'user-b', sessionId: created.sessionId })).rejects.toThrow(
      'session not found',
    )
  })

  it('asks the live holder for one new wake when the start failed', async () => {
    const { plane, service } = setup()
    const created = await service.create({ userId: 'user-a', projectId: 'proj-a' })
    await failStartOf({ plane, sessionId: created.sessionId })
    const { revoke } = liveHolderOf({ plane, sessionId: created.sessionId })

    expect(await service.wakePod({ userId: 'user-a', sessionId: created.sessionId })).toEqual({
      state: 'elsewhere',
    })
    expect(await wakeRetriesOf({ plane, sessionId: created.sessionId })).toHaveLength(1)
    expect(revoke).not.toHaveBeenCalled()
    expect(
      (await plane.readSession({ sessionId: created.sessionId }))?.sandboxStatusReason,
    ).toBeNull()
  })

  it('asks for a holder and for one new wake when the start failed with nobody holding it', async () => {
    const { plane, service } = setup()
    const created = await service.create({ userId: 'user-a', projectId: 'proj-a' })
    await failStartOf({ plane, sessionId: created.sessionId })

    expect(await service.wake({ userId: 'user-a', sessionId: created.sessionId })).toEqual({
      state: 'waking',
    })
    expect(await wakeRetriesOf({ plane, sessionId: created.sessionId })).toHaveLength(1)
    const { lease } = await plane.currentLease({ sessionId: created.sessionId })
    expect(lease.wantsHolder).toBe(true)
  })

  it('posts no wake retry while the start has not failed', async () => {
    const { plane, service } = setup()
    const created = await service.create({ userId: 'user-a', projectId: 'proj-a' })

    await service.wake({ userId: 'user-a', sessionId: created.sessionId })

    expect(await wakeRetriesOf({ plane, sessionId: created.sessionId })).toHaveLength(0)
  })

  it('records the wake for the agent37 status refresh from a start and from a wake', async () => {
    const requested: string[] = []
    const { service } = setup({
      statusRefresh: {
        wakeRequested: ({ session }) => {
          requested.push(session.sessionId)
        },
      },
    })
    const started = await service.create({ userId: 'user-a', projectId: 'proj-a' })
    const woken = await service.create({ userId: 'user-a', projectId: 'proj-a' })

    await service.wakePod({ userId: 'user-a', sessionId: started.sessionId })
    await service.wake({ userId: 'user-a', sessionId: woken.sessionId })

    expect(requested).toEqual([started.sessionId, woken.sessionId])
  })
})
