import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import {
  EPendingWork,
  ESandboxType,
  ETurnCause,
  ETurnEndedBy,
  ETurnOutcome,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { ControlPlane } from '../../control-plane'
import type { ControlStorePort, ControlTx } from '../../port'
import {
  createSessionParams,
  HOLDER_HOST,
  mint,
  PROJECT,
  said,
  SESSION,
  T0,
  THREAD,
  USER,
} from './support'
import type { ConformanceParams } from './conformance'
import { freshHosts } from './conformance-fresh-hosts'
import { describeControlPlaneStartFailures } from './conformance-start-failure'
import { branches, prStateOf } from './conformance-views.fixture'

const after = (params: { iso: string; offsetMs: number }): string =>
  new Date(Date.parse(params.iso) + params.offsetMs).toISOString()

const countingPlaneOf = (
  store: ControlStorePort,
): { plane: ControlPlane; counts: Record<string, number> } => {
  const counts: Record<string, number> = {}
  const countingTx = (tx: ControlTx): ControlTx =>
    new Proxy(tx, {
      get(target, property) {
        const value = Reflect.get(target, property, target)
        if (typeof value !== 'function') return value
        return (...args: unknown[]) => {
          const name = String(property)
          counts[name] = (counts[name] ?? 0) + 1
          return (value as (...callArgs: unknown[]) => unknown).apply(target, args)
        }
      },
    })
  const plane = new ControlPlane({
    store: new Proxy(store, {
      get(target, property) {
        if (property === 'transact')
          return (work: (tx: ControlTx) => Promise<unknown>) =>
            target.transact((tx) => work(countingTx(tx)))
        const value = Reflect.get(target, property, target)
        return typeof value === 'function' ? value.bind(target) : value
      },
    }),
    clock: () => T0,
  })
  return { plane, counts }
}

export function describeControlPlaneSessions(params: ConformanceParams): void {
  describeControlPlaneStartFailures(params)
  describe(`ControlPlane sessions (${params.name})`, () => {
    let plane: ControlPlane
    const hosts = freshHosts(params)
    let setNow: (iso: string) => void

    beforeEach(async () => {
      await params.reset()
      let now = T0
      setNow = (iso) => (now = iso)
      plane = new ControlPlane({ store: params.makeStore(), clock: () => now })
    })

    afterEach(() => hosts.releaseAll())

    const claimable = (limit = 100): Promise<string[]> => hosts.claimedByFreshHost({ plane, limit })

    const markPrepared = async (args: { sessionId: string; threadId: string }): Promise<void> => {
      const { epoch } = await plane.grant({ sessionId: args.sessionId, hostId: HOLDER_HOST })
      const head = await plane.head({ threadId: args.threadId })
      const outcome = await plane.append({
        threadId: args.threadId,
        epoch,
        events: mint({
          bodies: [{ type: 'workspace-prepared' }],
          epoch,
          from: head,
          threadId: args.threadId,
        }),
      })
      if (!outcome.ok) throw new Error(JSON.stringify(outcome.refusal))
      await plane.revoke({ sessionId: args.sessionId, wantsHolder: false })
    }

    const seedSession = async (seed: {
      sessionId: string
      offsetMs: number
      prepared?: boolean
    }): Promise<void> => {
      setNow(after({ iso: T0, offsetMs: seed.offsetMs }))
      const threadId = `t-${seed.sessionId}`
      await plane.createSession(
        createSessionParams({ sessionId: seed.sessionId, mainThreadId: threadId }),
      )
      if (seed.prepared === false) return
      await markPrepared({ sessionId: seed.sessionId, threadId })
    }

    describe('pod resize waiting', () => {
      const waitAt = after({ iso: T0, offsetMs: 1000 })
      const podThread = `t-${SESSION}`
      const AGENT37_SIZING = {
        cap: 8,
        offered: [
          { vcpus: 2, memoryGb: 4 },
          { vcpus: 4, memoryGb: 8 },
          { vcpus: 4, memoryGb: 16 },
          { vcpus: 4, memoryGb: 32 },
          { vcpus: 8, memoryGb: 64 },
        ],
        unavailable: [],
      }

      const podOf = async (): Promise<unknown> =>
        (await plane.readSessionView({ sessionId: SESSION, threadId: podThread })).value.status.pod

      it('holds the waiting phase until the shape applies', async () => {
        await seedSession({ sessionId: SESSION, offsetMs: 0 })
        const generation = await plane.recordPodDesired({
          sessionId: SESSION,
          vcpus: 4,
          memoryGb: 8,
        })
        expect(
          await plane.recordPodWaiting({ sessionId: SESSION, generation, since: waitAt }),
        ).toBe(true)
        expect((await plane.readSession({ sessionId: SESSION }))?.podWaitingSince).toBe(waitAt)
        expect(await podOf()).toEqual({
          desiredShape: { vcpus: 4, memoryGb: 8 },
          desiredVcpus: 4,
          phase: 'waiting',
          sandboxType: ESandboxType.Vm,
          power: { phase: 'asleep' },
          sizing: AGENT37_SIZING,
        })

        expect(
          await plane.recordPodApplied({
            sessionId: SESSION,
            vcpus: 4,
            memoryGb: 8,
            generation,
          }),
        ).toBe(true)
        expect((await plane.readSession({ sessionId: SESSION }))?.podWaitingSince).toBeNull()
        expect(await podOf()).toEqual({
          shape: { vcpus: 4, memoryGb: 8 },
          actualVcpus: 4,
          desiredShape: { vcpus: 4, memoryGb: 8 },
          desiredVcpus: 4,
          phase: 'steady',
          sandboxType: ESandboxType.Vm,
          power: { phase: 'asleep' },
          sizing: AGENT37_SIZING,
        })
      })

      it('drops the wait when a newer resize supersedes it', async () => {
        await seedSession({ sessionId: SESSION, offsetMs: 0 })
        const first = await plane.recordPodDesired({ sessionId: SESSION, vcpus: 4, memoryGb: 8 })
        await plane.recordPodWaiting({ sessionId: SESSION, generation: first, since: waitAt })

        const second = await plane.recordPodDesired({ sessionId: SESSION, vcpus: 8, memoryGb: 16 })
        expect((await plane.readSession({ sessionId: SESSION }))?.podWaitingSince).toBeNull()
        expect(
          await plane.recordPodWaiting({ sessionId: SESSION, generation: first, since: waitAt }),
        ).toBe(false)
        expect(await podOf()).toEqual({
          desiredShape: { vcpus: 8, memoryGb: 16 },
          desiredVcpus: 8,
          phase: 'resizing',
          sandboxType: ESandboxType.Vm,
          power: { phase: 'asleep' },
          sizing: AGENT37_SIZING,
        })
        expect(second).toBe(first + 1)
      })

      it('drops the wait when the resize fails', async () => {
        await seedSession({ sessionId: SESSION, offsetMs: 0 })
        const generation = await plane.recordPodDesired({
          sessionId: SESSION,
          vcpus: 4,
          memoryGb: 8,
        })
        await plane.recordPodWaiting({ sessionId: SESSION, generation, since: waitAt })

        await plane.recordPodFailed({ sessionId: SESSION, generation, error: 'no sandbox' })
        expect((await plane.readSession({ sessionId: SESSION }))?.podWaitingSince).toBeNull()
        expect(await podOf()).toEqual({
          desiredShape: { vcpus: 4, memoryGb: 8 },
          desiredVcpus: 4,
          phase: 'failed',
          error: 'no sandbox',
          sandboxType: ESandboxType.Vm,
          power: { phase: 'asleep' },
          sizing: AGENT37_SIZING,
        })
      })

      it('drops a disk the failed resize asked for when the next request names none', async () => {
        await seedSession({ sessionId: SESSION, offsetMs: 0 })
        const failed = await plane.recordPodDesired({
          sessionId: SESSION,
          vcpus: 2,
          memoryGb: 4,
          diskGb: 80,
        })
        await plane.recordPodFailed({ sessionId: SESSION, generation: failed, error: 'refused' })
        expect((await plane.readSession({ sessionId: SESSION }))?.podDesiredDiskGb).toBe(80)

        await plane.recordPodDesired({ sessionId: SESSION, vcpus: 4, memoryGb: 8 })

        const row = await plane.readSession({ sessionId: SESSION })
        expect(row?.podDesiredDiskGb).toBeNull()
        expect(row?.podResizeError).toBeNull()
      })

      it('replaces the failed disk with the one the next request names', async () => {
        await seedSession({ sessionId: SESSION, offsetMs: 0 })
        const failed = await plane.recordPodDesired({
          sessionId: SESSION,
          vcpus: 2,
          memoryGb: 4,
          diskGb: 80,
        })
        await plane.recordPodFailed({ sessionId: SESSION, generation: failed, error: 'refused' })

        await plane.recordPodDesired({ sessionId: SESSION, vcpus: 2, memoryGb: 4, diskGb: 60 })

        expect((await plane.readSession({ sessionId: SESSION }))?.podDesiredDiskGb).toBe(60)
      })

      it('keeps the desired disk across a shape-only request when nothing failed', async () => {
        await seedSession({ sessionId: SESSION, offsetMs: 0 })
        await plane.recordPodDesired({ sessionId: SESSION, vcpus: 4, memoryGb: 8, diskGb: 60 })

        await plane.recordPodDesired({ sessionId: SESSION, vcpus: 8, memoryGb: 16 })

        expect((await plane.readSession({ sessionId: SESSION }))?.podDesiredDiskGb).toBe(60)
      })

      it('cancels the wait by reverting to the applied shape', async () => {
        await seedSession({ sessionId: SESSION, offsetMs: 0 })
        const applied = await plane.recordPodDesired({
          sessionId: SESSION,
          vcpus: 2,
          memoryGb: 4,
        })
        await plane.recordPodApplied({
          sessionId: SESSION,
          vcpus: 2,
          memoryGb: 4,
          generation: applied,
        })
        const waiting = await plane.recordPodDesired({
          sessionId: SESSION,
          vcpus: 4,
          memoryGb: 8,
          diskGb: 30,
        })
        await plane.recordPodWaiting({ sessionId: SESSION, generation: waiting, since: waitAt })

        expect(await plane.cancelPodWait({ sessionId: SESSION })).toBe(true)

        const row = await plane.readSession({ sessionId: SESSION })
        expect(row?.podSizeGeneration).toBe(waiting + 1)
        expect(row?.podAppliedGeneration).toBe(waiting + 1)
        expect(row?.podWaitingSince).toBeNull()
        expect(row?.podDesiredDiskGb).toBeNull()
        expect(await podOf()).toEqual({
          shape: { vcpus: 2, memoryGb: 4 },
          actualVcpus: 2,
          desiredShape: { vcpus: 2, memoryGb: 4 },
          desiredVcpus: 2,
          phase: 'steady',
          sandboxType: ESandboxType.Vm,
          power: { phase: 'asleep' },
          sizing: AGENT37_SIZING,
        })
      })

      it('refuses to cancel when nothing waits for the pod', async () => {
        await seedSession({ sessionId: SESSION, offsetMs: 0 })
        const generation = await plane.recordPodDesired({
          sessionId: SESSION,
          vcpus: 4,
          memoryGb: 8,
        })

        expect(await plane.cancelPodWait({ sessionId: SESSION })).toBe(false)

        const row = await plane.readSession({ sessionId: SESSION })
        expect(row?.podSizeGeneration).toBe(generation)
        expect(row?.podDesiredVcpus).toBe(4)
        expect(row?.podWaitingSince).toBeNull()
      })

      it('claims the wait once for the recorded since', async () => {
        await seedSession({ sessionId: SESSION, offsetMs: 0 })
        const generation = await plane.recordPodDesired({
          sessionId: SESSION,
          vcpus: 4,
          memoryGb: 8,
        })
        await plane.recordPodWaiting({ sessionId: SESSION, generation, since: waitAt })

        expect(await plane.claimPodWait({ sessionId: SESSION, generation, since: waitAt })).toBe(
          true,
        )
        expect((await plane.readSession({ sessionId: SESSION }))?.podWaitingSince).toBeNull()
        expect(await plane.claimPodWait({ sessionId: SESSION, generation, since: waitAt })).toBe(
          false,
        )
      })

      it('claims nothing for another since or a stale generation', async () => {
        await seedSession({ sessionId: SESSION, offsetMs: 0 })
        const generation = await plane.recordPodDesired({
          sessionId: SESSION,
          vcpus: 4,
          memoryGb: 8,
        })
        await plane.recordPodWaiting({ sessionId: SESSION, generation, since: waitAt })

        const otherSince = after({ iso: waitAt, offsetMs: 1 })
        expect(
          await plane.claimPodWait({ sessionId: SESSION, generation, since: otherSince }),
        ).toBe(false)
        expect(
          await plane.claimPodWait({
            sessionId: SESSION,
            generation: generation + 1,
            since: waitAt,
          }),
        ).toBe(false)
        expect((await plane.readSession({ sessionId: SESSION }))?.podWaitingSince).toBe(waitAt)

        expect(await plane.claimPodWait({ sessionId: SESSION, generation, since: waitAt })).toBe(
          true,
        )
      })
    })

    it('creates a session and its main thread in one transaction', async () => {
      await plane.createSession({
        sessionId: SESSION,
        userId: USER,
        projectId: PROJECT,
        title: 'First session',
        mainThreadId: THREAD,
      })
      expect(await plane.readSession({ sessionId: SESSION })).toEqual({
        sessionId: SESSION,
        userId: USER,
        projectId: PROJECT,
        title: 'First session',
        mainThreadId: THREAD,
        createdAt: T0,
        archivedAt: null,
        deletedAt: null,
        modelRef: 'anthropic/claude-haiku-4-5',
        modelEffort: 'medium',
        modelFast: false,
        credentialSource: 'platform',
        sandboxType: ESandboxType.Vm,
        sandboxInstanceId: null,
        sandboxStatus: null,
        sandboxStatusAt: null,
        sandboxStatusReason: null,
        spawnedBySessionId: null,
        nested: true,
        podSessionId: null,
        podDesiredVcpus: null,
        podDesiredMemoryGb: null,
        podDesiredDiskGb: null,
        podSizeGeneration: 0,
        podActualVcpus: null,
        podActualMemoryGb: null,
        podAppliedGeneration: null,
        podResizeError: null,
        podWaitingSince: null,
        podParkedAt: null,
        podParkError: null,
        routineId: null,
      })
      expect(await plane.head({ threadId: THREAD })).toEqual({ seq: 0, hash: expect.any(String) })
      expect(await plane.readSession({ sessionId: 'unknown' })).toBeUndefined()
    })

    it('stores the sandbox type it is given', async () => {
      await plane.createSession({
        ...createSessionParams({ sessionId: SESSION, mainThreadId: THREAD }),
        sandboxType: ESandboxType.Performance,
      })
      expect((await plane.readSession({ sessionId: SESSION }))?.sandboxType).toBe(
        ESandboxType.Performance,
      )
    })

    it('pins the credential source and stores the instance id', async () => {
      await plane.createSession(createSessionParams({ sessionId: SESSION, mainThreadId: THREAD }))
      const row = await plane.readSession({ sessionId: SESSION })
      expect(row?.credentialSource).toBe('platform')
      expect(row?.sandboxInstanceId).toBeNull()

      expect(
        await plane.setSandboxInstanceId({ sessionId: SESSION, sandboxInstanceId: 'inst-1' }),
      ).toBe(true)
      expect((await plane.readSession({ sessionId: SESSION }))?.sandboxInstanceId).toBe('inst-1')
    })

    it('records the newest sandbox status of an instance and drops older events', async () => {
      await plane.createSession(createSessionParams({ sessionId: SESSION, mainThreadId: THREAD }))
      await plane.setSandboxInstanceId({ sessionId: SESSION, sandboxInstanceId: 'inst-1' })
      const newer = after({ iso: T0, offsetMs: 1000 })

      expect(
        await plane.setSandboxStatus({
          sandboxInstanceId: 'unknown-instance',
          status: 'running',
          reason: 'no such instance',
          at: newer,
        }),
      ).toBe(false)
      expect(
        await plane.setSandboxStatus({
          sandboxInstanceId: 'inst-1',
          status: 'running',
          reason: 'booted',
          at: newer,
        }),
      ).toBe(true)
      expect(
        await plane.setSandboxStatus({
          sandboxInstanceId: 'inst-1',
          status: 'sleeping',
          reason: 'idle timeout',
          at: T0,
        }),
      ).toBe(false)

      const row = await plane.readSession({ sessionId: SESSION })
      expect(row?.sandboxStatus).toBe('running')
      expect(row?.sandboxStatusAt).toBe(newer)
      expect(row?.sandboxStatusReason).toBe('booted')
    })

    it('clears the reason a failed start wrote, without moving the status', async () => {
      await plane.createSession(createSessionParams({ sessionId: SESSION, mainThreadId: THREAD }))
      await plane.setSandboxInstanceId({ sessionId: SESSION, sandboxInstanceId: 'inst-1' })
      await plane.setSandboxStatus({
        sandboxInstanceId: 'inst-1',
        status: 'waking',
        reason: 'The operation timed out before the instance was ready.',
        at: T0,
      })

      expect(await plane.clearSandboxStatusReason({ sessionId: SESSION })).toBe(true)
      const row = await plane.readSession({ sessionId: SESSION })
      expect(row?.sandboxStatus).toBe('waking')
      expect(row?.sandboxStatusReason).toBeNull()
      expect(await plane.clearSandboxStatusReason({ sessionId: SESSION })).toBe(false)
    })

    it('pins the complete model the session was created with', async () => {
      const created = await plane.createSession({
        sessionId: SESSION,
        userId: USER,
        projectId: PROJECT,
        mainThreadId: THREAD,
        model: { ref: 'anthropic/claude-opus-5-5', effort: 'low', fast: true },
      })
      expect(created).toEqual({
        modelRef: 'anthropic/claude-opus-5-5',
        modelEffort: 'low',
        modelFast: true,
      })
      const row = await plane.readSession({ sessionId: SESSION })
      expect(row?.modelRef).toBe('anthropic/claude-opus-5-5')
      expect(row?.modelEffort).toBe('low')
      expect(row?.modelFast).toBe(true)
    })

    it('sets a complete model on an existing session', async () => {
      await plane.createSession(createSessionParams({ sessionId: SESSION, mainThreadId: THREAD }))
      const written = await plane.setSessionModel({
        sessionId: SESSION,
        ask: { ref: 'anthropic/claude-opus-5-5', fast: true },
      })
      expect(written).toEqual({
        modelRef: 'anthropic/claude-opus-5-5',
        modelEffort: 'medium',
        modelFast: true,
      })
      expect(await plane.readSession({ sessionId: SESSION })).toMatchObject(written)
      await expect(
        plane.setSessionModel({ sessionId: 'unknown', ask: { ref: 'anthropic/claude-opus-5-5' } }),
      ).rejects.toThrow('unknown session unknown')
    })

    it('lists sessions newest first per user with the limit clamped', async () => {
      for (const [index, sessionId] of ['s-a', 's-b', 's-c'].entries()) {
        setNow(after({ iso: T0, offsetMs: index * 1000 }))
        await plane.createSession(
          createSessionParams({ sessionId, mainThreadId: `t-${sessionId}` }),
        )
      }
      setNow(T0)
      await plane.createSession({
        sessionId: 'other-user',
        userId: 'user-2',
        projectId: PROJECT,
        mainThreadId: 't-other',
      })
      setNow(after({ iso: T0, offsetMs: 5000 }))
      await plane.createSession({
        sessionId: 'other-project',
        userId: USER,
        projectId: 'project-2',
        mainThreadId: 't-other-project',
      })
      const listed = await plane.listSessions({ userId: USER, limit: 10 })
      expect(listed.map((row) => row.sessionId)).toEqual(['other-project', 's-c', 's-b', 's-a'])
      const filtered = await plane.listSessions({ userId: USER, projectId: PROJECT, limit: 2 })
      expect(filtered.map((row) => row.sessionId)).toEqual(['s-c', 's-b'])
      expect(filtered[0]?.title).toBeNull()
    })

    it('digests each session with its last event time and first posted message', async () => {
      await seedSession({ sessionId: 's-a', offsetMs: 0, prepared: false })
      await seedSession({ sessionId: 's-b', offsetMs: 1000 })
      await plane.post({
        sessionId: 's-a',
        kind: 'message',
        payload: '{"text":"first","via":"operator"}',
      })
      await plane.post({
        sessionId: 's-a',
        kind: 'message',
        payload: '{"text":"second","via":"operator"}',
      })
      await plane.post({ sessionId: 's-a', kind: 'stop', payload: '{}' })
      const digests = await plane.listSessionDigests({ userId: USER, limit: 10 })
      expect(digests.map((row) => row.sessionId)).toEqual(['s-b', 's-a'])
      expect(digests[0]?.lastEventAt).toBe(T0)
      expect(digests[0]?.firstMessageText).toBeNull()
      expect(digests[1]?.lastEventAt).toBeNull()
      expect(digests[1]?.firstMessageText).toBe('first')
      const scoped = await plane.listSessionDigests({ userId: USER, projectId: 'nope', limit: 10 })
      expect(scoped).toEqual([])
    })

    it('archives and unarchives a session and digests carry the stamp', async () => {
      await seedSession({ sessionId: 's-a', offsetMs: 0 })
      await seedSession({ sessionId: 's-b', offsetMs: 1000 })
      const stamp = after({ iso: T0, offsetMs: 5000 })
      await plane.setSessionArchived({ sessionId: 's-a', archivedAt: stamp })
      expect((await plane.readSession({ sessionId: 's-a' }))?.archivedAt).toBe(stamp)
      const archived = await plane.listSessionDigests({ userId: USER, limit: 10 })
      expect(archived.map((row) => [row.sessionId, row.archivedAt])).toEqual([
        ['s-b', null],
        ['s-a', stamp],
      ])
      await plane.setSessionArchived({ sessionId: 's-a', archivedAt: null })
      const restored = await plane.listSessionDigests({ userId: USER, limit: 10 })
      expect(restored.map((row) => row.archivedAt)).toEqual([null, null])
    })

    it('matches the per-row digests across fresh and stale views, live and dead leases and tracked pull requests', async () => {
      const sessionIds = ['s-0', 's-1', 's-2', 's-3', 's-4', 's-5']
      const liveHost = await params.nextHostId()
      const releaseLive = await params.holdPresence(liveHost)
      try {
        for (const [index, sessionId] of sessionIds.entries()) {
          setNow(after({ iso: T0, offsetMs: index * 1000 }))
          const threadId = `t-${sessionId}`
          await plane.createSession(createSessionParams({ sessionId, mainThreadId: threadId }))
          const lease = await plane.grant({ sessionId, hostId: liveHost })
          const bodies: RecordEventBody[] = [said(`hello ${sessionId}`)]
          if (index === 0 || index === 2) bodies.push(branches)
          const appended = await plane.append({
            threadId,
            epoch: lease.epoch,
            events: mint({
              bodies,
              epoch: lease.epoch,
              from: await plane.head({ threadId }),
              threadId,
            }),
          })
          if (!appended.ok) throw new Error(JSON.stringify(appended.refusal))
          if (index !== 2 && index !== 5) await plane.readSessionView({ sessionId, threadId })
          if (index === 1 || index === 4) {
            const stale = await plane.append({
              threadId,
              epoch: lease.epoch,
              events: mint({
                bodies: [said('later')],
                epoch: lease.epoch,
                from: appended.head,
                threadId,
              }),
            })
            if (!stale.ok) throw new Error(JSON.stringify(stale.refusal))
          }
          if (index === 2 || index === 3 || index === 4) {
            await plane.revoke({ sessionId, wantsHolder: false })
          }
        }
        if (params.seedPrState !== undefined) {
          await params.seedPrState(prStateOf({ number: 20, state: 'open', updatedAt: T0 }))
        }

        await plane.listSessionDigests({ userId: USER, limit: 100, withView: true })
        await plane.viewCatchUpIdle()
        const batched = await plane.listSessionDigests({ userId: USER, limit: 100, withView: true })
        expect(batched.map((row) => row.sessionId)).toEqual([...sessionIds].reverse())
        const perRow: typeof batched = []
        for (const row of batched) {
          const [one] = await plane.listSessionDigests({
            userId: USER,
            sessionId: row.sessionId,
            limit: 1,
            withView: true,
          })
          if (one !== undefined) perRow.push(one)
        }
        expect(batched).toEqual(perRow)

        const byId = new Map(batched.map((row) => [row.sessionId, row]))
        expect(byId.get('s-0')?.view?.primaryBranch).toBe('feat')
        expect(byId.get('s-0')?.view?.pullRequest).toMatchObject({ number: 20, state: 'open' })
        if (params.seedPrState !== undefined) {
          expect(byId.get('s-2')?.view?.pullRequest).toMatchObject({ number: 20, state: 'open' })
        }
        expect(byId.get('s-1')?.view?.pullRequest).toBeNull()
        expect(batched.every((row) => row.view !== null)).toBe(true)
      } finally {
        await releaseLive()
      }
    })

    it('reads a fresh digest page in a constant number of calls regardless of row count', async () => {
      const counted = countingPlaneOf(params.makeStore())
      for (let index = 0; index < 12; index += 1) {
        const sessionId = `count-${index}`
        const threadId = `t-${sessionId}`
        await counted.plane.createSession(
          createSessionParams({ sessionId, mainThreadId: threadId }),
        )
        await counted.plane.readSessionView({ sessionId, threadId })
      }
      for (const key of Object.keys(counted.counts)) delete counted.counts[key]

      const digests = await counted.plane.listSessionDigests({
        userId: USER,
        limit: 100,
        withView: true,
      })

      expect(digests).toHaveLength(12)
      expect(counted.counts.readThreads).toBe(1)
      expect(counted.counts.readSessionViews).toBe(1)
      expect(counted.counts.readLeases).toBe(1)
      expect(counted.counts.hostsPresent ?? 0).toBeLessThanOrEqual(1)
      expect(counted.counts.readTrackedPullRequests).toBe(1)
      expect(counted.counts.readThread ?? 0).toBe(0)
      expect(counted.counts.readSessionView ?? 0).toBe(0)
      expect(counted.counts.readLease ?? 0).toBe(0)
      expect(counted.counts.hostPresent ?? 0).toBe(0)
      expect(counted.counts.lockThread ?? 0).toBe(0)
    })

    it('digests the last assistant seq of the main thread', async () => {
      await seedSession({ sessionId: 's-a', offsetMs: 0 })
      const first = await plane.grant({ sessionId: 's-a', hostId: HOLDER_HOST })
      const head = await plane.head({ threadId: 't-s-a' })
      const appended = await plane.append({
        threadId: 't-s-a',
        epoch: first.epoch,
        events: mint({
          bodies: [
            { type: 'assistant-said', parts: [{ type: 'text', text: 'hello' }] },
            { type: 'assistant-said', parts: [{ type: 'text', text: 'again' }] },
          ],
          epoch: first.epoch,
          from: head,
          threadId: 't-s-a',
        }),
      })
      if (!appended.ok) throw new Error(JSON.stringify(appended.refusal))
      const [digest] = await plane.listSessionDigests({ userId: USER, limit: 10 })
      expect(digest?.lastAssistantSeq).toBe(appended.head.seq)
      expect(digest?.readSeq).toBeNull()
    })

    it('digests the head seq and the last turn ending of the main thread', async () => {
      await seedSession({ sessionId: 's-a', offsetMs: 0 })
      const granted = await plane.grant({ sessionId: 's-a', hostId: HOLDER_HOST })
      const head = await plane.head({ threadId: 't-s-a' })
      const [beforeAppend] = await plane.listSessionDigests({ userId: USER, limit: 10 })
      expect(beforeAppend?.lastTurn).toBeNull()

      const appended = await plane.append({
        threadId: 't-s-a',
        epoch: granted.epoch,
        events: mint({
          bodies: [
            { type: 'turn-started', turnId: 'turn-1', cause: ETurnCause.Input },
            {
              type: 'turn-ended',
              turnId: 'turn-1',
              outcome: ETurnOutcome.Completed,
              by: ETurnEndedBy.Agent,
            },
          ],
          epoch: granted.epoch,
          from: head,
          threadId: 't-s-a',
        }),
      })
      if (!appended.ok) throw new Error(JSON.stringify(appended.refusal))

      const [digest] = await plane.listSessionDigests({ userId: USER, limit: 10 })
      expect(digest?.headSeq).toBe(appended.head.seq)
      expect(digest?.lastTurn).toEqual({
        seq: appended.head.seq,
        outcome: ETurnOutcome.Completed,
        by: ETurnEndedBy.Agent,
        at: T0,
      })
    })

    it('digests the notify facts and the time of the last turn ending', async () => {
      await seedSession({ sessionId: 's-a', offsetMs: 0 })
      const granted = await plane.grant({ sessionId: 's-a', hostId: HOLDER_HOST })
      const head = await plane.head({ threadId: 't-s-a' })
      const appended = await plane.append({
        threadId: 't-s-a',
        epoch: granted.epoch,
        events: mint({
          bodies: [
            { type: 'turn-started', turnId: 'turn-1', cause: ETurnCause.Input },
            {
              type: 'turn-ended',
              turnId: 'turn-1',
              outcome: ETurnOutcome.Completed,
              by: ETurnEndedBy.Agent,
              notify: { pending: [EPendingWork.Shell], operatorTurn: false },
            },
          ],
          epoch: granted.epoch,
          from: head,
          threadId: 't-s-a',
        }),
      })
      if (!appended.ok) throw new Error(JSON.stringify(appended.refusal))

      const [digest] = await plane.listSessionDigests({ userId: USER, limit: 10 })
      expect(digest?.lastTurn).toEqual({
        seq: appended.head.seq,
        outcome: ETurnOutcome.Completed,
        by: ETurnEndedBy.Agent,
        at: T0,
        notify: { pending: [EPendingWork.Shell], operatorTurn: false },
      })
    })

    it('marks a session read monotonically and digests the cursor', async () => {
      await seedSession({ sessionId: 's-a', offsetMs: 0 })
      expect(await plane.markSessionRead({ sessionId: 's-a', seq: 4 })).toBe(4)
      expect(await plane.markSessionRead({ sessionId: 's-a', seq: 2 })).toBe(4)
      expect(await plane.markSessionRead({ sessionId: 's-a', seq: 7 })).toBe(7)
      const [digest] = await plane.listSessionDigests({ userId: USER, limit: 10 })
      expect(digest?.readSeq).toBe(7)
    })

    it('refuses to mark an unknown session read', async () => {
      await expect(plane.markSessionRead({ sessionId: 'nope', seq: 1 })).rejects.toThrow(
        'unknown session nope',
      )
    })

    it('refuses to archive an unknown session', async () => {
      await expect(plane.setSessionArchived({ sessionId: 'nope', archivedAt: T0 })).rejects.toThrow(
        'unknown session nope',
      )
    })

    it('clamps the session list to 100', async () => {
      for (let index = 0; index < 101; index += 1) {
        setNow(after({ iso: T0, offsetMs: index }))
        await plane.createSession(
          createSessionParams({
            sessionId: `s-${String(index).padStart(3, '0')}`,
            mainThreadId: `t-s-${index}`,
          }),
        )
      }
      const listed = await plane.listSessions({ userId: USER, limit: 500 })
      expect(listed.length).toBe(100)
      expect(listed[0]?.sessionId).toBe('s-100')
      expect(listed[99]?.sessionId).toBe('s-001')
    })

    it('claims only sessions that need a holder, in creation order, limited', async () => {
      await seedSession({ sessionId: 'idle-released', offsetMs: 1000 })
      await plane.grant({ sessionId: 'idle-released', hostId: HOLDER_HOST })
      await plane.revoke({ sessionId: 'idle-released', wantsHolder: false })

      await seedSession({ sessionId: 'never-leased-posted', offsetMs: 2000 })
      await plane.post({ sessionId: 'never-leased-posted', kind: 'user', payload: '"hi"' })

      await seedSession({ sessionId: 'absent-holder', offsetMs: 3000 })
      await plane.grant({ sessionId: 'absent-holder', hostId: HOLDER_HOST })

      await seedSession({ sessionId: 'live-holder', offsetMs: 4000 })
      const liveHost = await params.nextHostId()
      const releaseLive = await params.holdPresence(liveHost)
      await plane.grant({ sessionId: 'live-holder', hostId: liveHost })

      await seedSession({ sessionId: 'drain-revoked', offsetMs: 5000 })
      await plane.grant({ sessionId: 'drain-revoked', hostId: HOLDER_HOST })
      await plane.revoke({ sessionId: 'drain-revoked', wantsHolder: true })

      await seedSession({ sessionId: 'granted-again', offsetMs: 6000 })
      await plane.revoke({ sessionId: 'granted-again', wantsHolder: true })
      await plane.grant({ sessionId: 'granted-again', hostId: liveHost })

      expect(await claimable(2)).toEqual(['never-leased-posted', 'absent-holder'])
      expect(await claimable(5000)).toEqual(['drain-revoked'])
      expect(await claimable()).toEqual([])
      await releaseLive()
    })

    it('claims a held session whose host is absent, not one whose host is present', async () => {
      await seedSession({ sessionId: SESSION, offsetMs: 0 })
      const hostId = await params.nextHostId()
      const release = await params.holdPresence(hostId)
      await plane.grant({ sessionId: SESSION, hostId })
      expect(await claimable()).toEqual([])
      await release()
      expect(await claimable()).toEqual([SESSION])
    })

    it('claims a never-leased session with an empty inbox until its workspace is prepared', async () => {
      await seedSession({ sessionId: SESSION, offsetMs: 0, prepared: false })
      expect(await claimable()).toEqual([SESSION])
    })

    it('does not claim a prepared never-leased session with an empty inbox', async () => {
      await seedSession({ sessionId: SESSION, offsetMs: 0 })
      expect(await claimable()).toEqual([])
    })

    it('claims an unprepared session among prepared ones, in creation order', async () => {
      await seedSession({ sessionId: 'prepared-old', offsetMs: 0 })
      await seedSession({ sessionId: 'fresh-a', offsetMs: 1000, prepared: false })
      await seedSession({ sessionId: 'prepared-new', offsetMs: 2000 })
      await seedSession({ sessionId: 'fresh-b', offsetMs: 3000, prepared: false })
      expect(await claimable()).toEqual(['fresh-a', 'fresh-b'])
    })

    it('stops claiming a session once it has turns, even without a prepare event', async () => {
      await seedSession({ sessionId: SESSION, offsetMs: 0, prepared: false })
      const { epoch } = await plane.grant({ sessionId: SESSION, hostId: HOLDER_HOST })
      const outcome = await plane.append({
        threadId: `t-${SESSION}`,
        epoch,
        events: mint({
          bodies: [{ type: 'user-said', text: 'hi' }],
          epoch,
          threadId: `t-${SESSION}`,
        }),
      })
      if (!outcome.ok) throw new Error(JSON.stringify(outcome.refusal))
      await plane.revoke({ sessionId: SESSION, wantsHolder: false })
      expect(await claimable()).toEqual([])
    })

    it('does not claim a session whose only inbox entry is consumed', async () => {
      setNow(T0)
      await plane.createSession(createSessionParams({ sessionId: SESSION, mainThreadId: THREAD }))
      const { epoch } = await plane.grant({ sessionId: SESSION, hostId: HOLDER_HOST })
      const { inboxId } = await plane.post({
        sessionId: SESSION,
        kind: 'user',
        payload: '{"text":"a","via":"operator"}',
      })
      const outcome = await plane.append({
        threadId: THREAD,
        epoch,
        events: mint({
          bodies: [{ type: 'workspace-prepared' }, { type: 'input-consumed', inboxId }],
          epoch,
        }),
      })
      if (!outcome.ok) throw new Error(JSON.stringify(outcome.refusal))
      await plane.revoke({ sessionId: SESSION, wantsHolder: false })
      expect(await claimable()).toEqual([])
    })

    it('does not claim a failed session whose only pending message is covered, until a newer one arrives', async () => {
      setNow(T0)
      await plane.createSession(createSessionParams({ sessionId: SESSION, mainThreadId: THREAD }))
      await plane.post({
        sessionId: SESSION,
        kind: 'message',
        payload: '{"text":"a","via":"operator"}',
      })
      const { epoch } = await plane.grant({ sessionId: SESSION, hostId: HOLDER_HOST })
      const outcome = await plane.append({
        threadId: THREAD,
        epoch,
        events: mint({
          bodies: [{ type: 'workspace-prepare-failed', reason: 'clone failed', inboxHead: 1 }],
          epoch,
        }),
      })
      if (!outcome.ok) throw new Error(JSON.stringify(outcome.refusal))
      await plane.revoke({ sessionId: SESSION, wantsHolder: false })
      expect(await claimable()).toEqual([])
      await plane.post({
        sessionId: SESSION,
        kind: 'message',
        payload: '{"text":"b","via":"operator"}',
      })
      expect(await claimable()).toEqual([SESSION])
    })

    it('claims a session posted to after an idle release, but not before', async () => {
      await seedSession({ sessionId: SESSION, offsetMs: 0 })
      await plane.grant({ sessionId: SESSION, hostId: HOLDER_HOST })
      await plane.revoke({ sessionId: SESSION, wantsHolder: false })
      expect(await claimable()).toEqual([])
      await plane.post({ sessionId: SESSION, kind: 'user', payload: '"later"' })
      expect(await claimable()).toEqual([SESSION])
    })

    it('never claims an archived session, and claims it again once unarchived', async () => {
      await seedSession({ sessionId: SESSION, offsetMs: 0, prepared: false })
      await plane.setSessionArchived({
        sessionId: SESSION,
        archivedAt: after({ iso: T0, offsetMs: 1000 }),
      })

      expect(await claimable()).toEqual([])

      await plane.setSessionArchived({ sessionId: SESSION, archivedAt: null })
      expect(await claimable()).toEqual([SESSION])
    })

    it('leaves a posted message waiting in an archived session, and claims it on unarchive', async () => {
      await seedSession({ sessionId: SESSION, offsetMs: 0 })
      await plane.post({ sessionId: SESSION, kind: 'user', payload: '"later"' })
      await plane.setSessionArchived({
        sessionId: SESSION,
        archivedAt: after({ iso: T0, offsetMs: 1000 }),
      })

      expect(await claimable()).toEqual([])

      await plane.setSessionArchived({ sessionId: SESSION, archivedAt: null })
      expect(await claimable()).toEqual([SESSION])
    })

    describe('pod park', () => {
      const parkedRow = () => plane.readSession({ sessionId: SESSION })

      it('records the park, clears it, and reports the second clear as unchanged', async () => {
        await seedSession({ sessionId: SESSION, offsetMs: 0 })
        const { parkedAt } = await plane.parkPod({ sessionId: SESSION })

        expect((await parkedRow())?.podParkedAt).toBe(parkedAt)
        expect((await parkedRow())?.podParkError).toBeNull()
        expect(await plane.clearPodPark({ sessionId: SESSION })).toBe(true)
        expect(await plane.clearPodPark({ sessionId: SESSION })).toBe(false)
        expect((await parkedRow())?.podParkedAt).toBeNull()
      })

      it('fails only the park its record still names', async () => {
        await seedSession({ sessionId: SESSION, offsetMs: 0 })
        const { parkedAt } = await plane.parkPod({ sessionId: SESSION })

        expect(
          await plane.failPodPark({
            sessionId: SESSION,
            parkedAt: after({ iso: parkedAt, offsetMs: 1000 }),
            error: 'sleep failed',
          }),
        ).toBe(false)
        expect(
          await plane.failPodPark({ sessionId: SESSION, parkedAt, error: 'sleep failed' }),
        ).toBe(true)
        expect((await parkedRow())?.podParkError).toBe('sleep failed')
        expect((await parkedRow())?.podParkedAt).toBe(parkedAt)
      })

      it('clears the park when a message asks for a holder and keeps it on a stop', async () => {
        await seedSession({ sessionId: SESSION, offsetMs: 0 })
        await plane.parkPod({ sessionId: SESSION })

        await plane.post({ sessionId: SESSION, kind: 'stop', payload: '{}' })
        expect((await parkedRow())?.podParkedAt).not.toBeNull()

        await plane.post({ sessionId: SESSION, kind: 'user', payload: '"wake up"' })
        expect((await parkedRow())?.podParkedAt).toBeNull()
      })

      it('starts a fresh park after a clear and keeps the newest park on failure', async () => {
        await seedSession({ sessionId: SESSION, offsetMs: 0 })
        const first = await plane.parkPod({ sessionId: SESSION })
        await plane.clearPodPark({ sessionId: SESSION })
        setNow(after({ iso: T0, offsetMs: 5000 }))
        const second = await plane.parkPod({ sessionId: SESSION })

        expect(
          await plane.failPodPark({
            sessionId: SESSION,
            parkedAt: first.parkedAt,
            error: 'stale failure',
          }),
        ).toBe(false)
        expect((await parkedRow())?.podParkedAt).toBe(second.parkedAt)
        expect((await parkedRow())?.podParkError).toBeNull()
      })
    })
  })
}
