import { composeCommands } from '@dltech/atlas-commands'
import { FakeMediaStore } from '@dltech/atlas-media/testing'
import { describe, expect, it } from 'bun:test'
import { NotFoundException } from '@nestjs/common'
import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import {
  canonicalJson,
  chainEvents,
  spillBody,
  toCallId,
  toRunId,
  toThreadId,
  type RecordEventBody,
} from '@dltech/atlas-core'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { BackgroundWork } from '../../../_core/ports/background-work'
import { NoSessionTitler } from '../../../_core/ports/session-titler'
import { FakeMediaRegistry } from './media-registry.fake'
import { NoJobsDispatcher } from './jobs-dispatcher.fake'
import { SessionsService } from './sessions.service'
import { ProjectAccess } from './project-access'

class NoBackgroundWork extends BackgroundWork {
  keepAlive(): void {}
}

const NOW = '2026-11-03T12:00:00.000Z'

class FakeProjectAccess extends ProjectAccess {
  async ownerOf(args: { projectId: string }): Promise<string | undefined> {
    return args.projectId === 'proj-a' ? 'user-a' : undefined
  }
}

describe('SessionsService blob reads', () => {
  const testDb = useTestDatabase()

  const setup = () => {
    const plane = new ControlPlane({ store: new PostgresControlStore(testDb().db) })
    const service = new SessionsService(
      plane,
      new FakeProjectAccess(),
      new NoSessionTitler(),
      new NoBackgroundWork(),
      new FakeMediaRegistry(),
      new FakeMediaStore(),
      composeCommands([]),
      {
        resizeHandler: () => async () => undefined,
        cancelHandler: () => async () => undefined,
        replaceHandler: () => async () => undefined,
      },
      { sleep: async () => ({ state: 'sleeping' }), parkArchived: async () => undefined },
      new NoJobsDispatcher(),
    )
    return { plane, service }
  }

  const seedSpilledToolResult = async (args: {
    plane: ControlPlane
    service: SessionsService
    userId: string
    repetitions?: number
  }) => {
    const created = await args.service.create({ userId: args.userId, projectId: 'proj-a' })
    const lease = await args.plane.grant({
      sessionId: created.sessionId,
      hostId: 9001,
    })
    const output = { text: 'tool-output-'.repeat(args.repetitions ?? 800_000) }
    const { body, blobs } = spillBody({
      body: { type: 'tool-result', callId: toCallId('call-1'), name: 'bash', output },
      thresholdBytes: 262_144,
    })
    const blob = blobs[0]
    if (blob === undefined) throw new Error('expected a spill')
    const outcome = await args.plane.append({
      threadId: created.mainThreadId,
      epoch: lease.epoch,
      events: chainEvents({
        threadId: toThreadId(created.mainThreadId),
        runId: toRunId('run-1'),
        epoch: lease.epoch,
        at: NOW,
        bodies: [body as RecordEventBody],
      }),
      blobs,
    })
    if (!outcome.ok) throw new Error('append refused')
    return { created, blob, output }
  }

  it('pages a 10 MB spilled tool-result under the cap and reads the blob in ranges', async () => {
    const { service, plane } = setup()
    const { created, blob, output } = await seedSpilledToolResult({
      plane,
      service,
      userId: 'user-a',
    })

    const page = await service.events({ userId: 'user-a', sessionId: created.sessionId })
    expect(page.events).toHaveLength(1)
    expect(page.events[0]).toMatchObject({
      type: 'tool-result',
      output: { $blob: { hash: blob.hash, size: blob.bytes.byteLength } },
    })
    expect(JSON.stringify(page).length).toBeLessThan(2_000_000)

    const chunks: Buffer[] = []
    let offset = 0
    for (;;) {
      const part = await service.blob({
        userId: 'user-a',
        sessionId: created.sessionId,
        hash: blob.hash,
        offset,
        length: 1_000_000,
      })
      expect(part.offset).toBe(offset)
      const bytes = Buffer.from(part.bytes, 'base64')
      expect(bytes.byteLength).toBeLessThanOrEqual(1_000_000)
      chunks.push(bytes)
      offset += bytes.byteLength
      if (offset >= part.size) break
    }
    const reassembled = Buffer.concat(chunks)
    expect(reassembled.equals(Buffer.from(canonicalJson(output), 'utf8'))).toBe(true)
  }, 20_000)

  it('opens an expired archive and restores the original log and blob in place', async () => {
    const { service, plane } = setup()
    const userId = 'user-a'
    const { created, blob } = await seedSpilledToolResult({
      plane,
      service,
      userId,
      repetitions: 25_000,
    })
    const { sessionId } = created
    const owner = { userId, sessionId }
    await service.archive({ ...owner, archived: true })
    await testDb().db.orm.public.Session.where({ id: sessionId }).updateAndCount({
      deletedAt: new Date(),
      podRetiredAt: new Date(),
      sandboxStatus: 'deleted',
    })
    expect((await service.list({ userId })).sessions).toEqual([])
    expect(
      (await service.list({ userId, archivedOnly: true, projectId: 'proj-a' })).sessions,
    ).toMatchObject([{ sessionId, sandboxRemoved: true }])
    expect((await service.list(owner)).sessions).toHaveLength(1)
    const original = await service.events(owner)
    expect(original.events).toHaveLength(1)
    const page = { ...owner, hash: blob.hash, length: 32 }
    const first = await service.blob(page)
    await expect(service.blob({ ...page, userId: 'user-b' })).rejects.toBeInstanceOf(
      NotFoundException,
    )
    await service.archive({ ...owner, archived: false })
    expect((await service.list({ userId })).sessions).toMatchObject([
      { sessionId, archivedAt: null },
    ])
    expect(await service.events(owner)).toEqual(original)
    expect(await service.blob(page)).toEqual(first)
  })

  it('never serves another session’s blob or an unreferenced hash', async () => {
    const { service, plane } = setup()
    const { created, blob } = await seedSpilledToolResult({ plane, service, userId: 'user-a' })

    await expect(
      service.blob({ userId: 'user-b', sessionId: created.sessionId, hash: blob.hash }),
    ).rejects.toBeInstanceOf(NotFoundException)

    const second = await service.create({ userId: 'user-a', projectId: 'proj-a' })
    await expect(
      service.blob({ userId: 'user-a', sessionId: second.sessionId, hash: blob.hash }),
    ).rejects.toBeInstanceOf(NotFoundException)

    const attackLease = await plane.grant({
      sessionId: second.sessionId,
      hostId: 9002,
    })
    const planted = await plane.append({
      threadId: second.mainThreadId,
      epoch: attackLease.epoch,
      events: chainEvents({
        threadId: toThreadId(second.mainThreadId),
        runId: toRunId('run-2'),
        epoch: attackLease.epoch,
        at: NOW,
        bodies: [{ type: 'user-said', text: `the victim hash is ${blob.hash}` }],
      }),
    })
    expect(planted.ok).toBe(true)
    await expect(
      service.blob({ userId: 'user-a', sessionId: second.sessionId, hash: blob.hash }),
    ).rejects.toBeInstanceOf(NotFoundException)

    await expect(
      service.blob({ userId: 'user-a', sessionId: created.sessionId, hash: 'f'.repeat(64) }),
    ).rejects.toBeInstanceOf(NotFoundException)
  })
})
