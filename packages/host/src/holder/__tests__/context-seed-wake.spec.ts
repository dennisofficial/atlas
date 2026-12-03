import { describe, expect, it } from 'bun:test'

import {
  initialHostState,
  spawnFileOfText,
  type InboxEntry,
  type SpawnFile,
} from '@dltech/atlas-core'
import type { LogPort } from '@dltech/atlas-observability'

import { WorkspaceGate } from '../../calls/workspace-gate'
import { ContextSeedGate } from '../context-seed'
import type { HeldSessionDeps } from '../held-session-deps'
import type { PrepareResult, SessionRuntime } from '../ports'
import type { SessionRecord } from '../record/record-adapter'

const SESSION = 'session-seed-wake'
const INBOX_ID = 3
const FILES: readonly SpawnFile[] = [spawnFileOfText({ path: 'plan.md', text: 'the plan' })]
const ENTRY: InboxEntry = {
  sessionId: SESSION,
  inboxId: INBOX_ID,
  kind: 'message',
  threadId: null,
  senderSessionId: null,
  postedAt: '2026-12-03T00:00:00.000Z',
  consumedSeq: null,
  payload: JSON.stringify({ text: 'read the plan', files: FILES }),
}

type Placement = { written: number; refused: readonly string[] }

const deferred = <T>() => Promise.withResolvers<T>()

const flushed = async (): Promise<void> => {
  for (let pass = 0; pass < 10; pass += 1) await Promise.resolve()
}

const seedRigOf = (gateState: 'pending' | 'prepared' | 'none') => {
  const gate = new WorkspaceGate()
  const wake = deferred<PrepareResult>()
  if (gateState === 'pending') gate.arm(wake.promise)
  const placements: ReturnType<typeof deferred<Placement>>[] = []
  const errors: string[] = []
  const log = { error: (entry: { message: string }) => errors.push(entry.message) }
  const deps = {
    sessionId: SESSION,
    plane: { readInboxEntry: async () => ENTRY },
    log: log as unknown as LogPort,
  } as unknown as HeldSessionDeps
  const runtime = {
    ...(gateState === 'none' ? {} : { workspaceGate: gate }),
    placeContextFiles: () => {
      const placement = deferred<Placement>()
      placements.push(placement)
      return placement.promise
    },
  } as unknown as SessionRuntime
  const record = {
    eventCache: () => ({
      hostState: () => ({
        ...initialHostState,
        marks: { ...initialHostState.marks, firstPostedInboxId: INBOX_ID },
      }),
    }),
  } as unknown as SessionRecord
  const seed = new ContextSeedGate({ deps, runtime: () => runtime, record: () => record })
  const settledOf = <T>(promise: Promise<T>) => {
    let settled = false
    void promise.then(() => {
      settled = true
    })
    return () => settled
  }
  return { gate, wake, seed, placements, errors, settledOf }
}

describe('seeding context files before a turn while the sandbox wakes', () => {
  it('starts the turn at once on a prepared session and places the files once the sandbox woke, before any pod call', async () => {
    const rig = seedRigOf('pending')

    expect(await rig.seed.beforeTurn({ entries: [ENTRY], preparedBefore: true })).toEqual({
      ok: true,
    })
    const podCall = rig.settledOf(rig.gate.wait())
    await flushed()
    expect(rig.placements).toHaveLength(0)

    rig.wake.resolve({ ok: true })
    await flushed()
    expect(rig.placements).toHaveLength(1)
    expect(podCall()).toBe(false)

    rig.placements[0]?.resolve({ written: 1, refused: [] })
    await flushed()
    expect(podCall()).toBe(true)
  })

  it('fails the pod calls with the reason a placement after the wake failed', async () => {
    const rig = seedRigOf('pending')

    await rig.seed.beforeTurn({ entries: [ENTRY], preparedBefore: true })
    rig.wake.resolve({ ok: true })
    await flushed()
    rig.placements[0]?.resolve({ written: 0, refused: ['plan.md is outside the folder'] })

    expect(await rig.gate.wait()).toEqual({
      state: 'failed',
      message:
        'the workspace failed to prepare: could not place the attached context files: plan.md is outside the folder',
    })
    expect(rig.errors).toEqual([`placing the attached context files of ${SESSION} failed`])
  })

  it('places nothing when the wake fails', async () => {
    const rig = seedRigOf('pending')

    await rig.seed.beforeTurn({ entries: [ENTRY], preparedBefore: true })
    rig.wake.resolve({ ok: false, reason: 'agent37 never answered' })

    expect(await rig.gate.wait()).toEqual({
      state: 'failed',
      message: 'the workspace failed to prepare: agent37 never answered',
    })
    expect(rig.placements).toHaveLength(0)
    expect(rig.errors).toEqual([])
  })

  it('waits for the files of a session that was never prepared', async () => {
    const rig = seedRigOf('pending')

    const turn = rig.settledOf(rig.seed.beforeTurn({ entries: [ENTRY], preparedBefore: false }))
    await flushed()
    expect(turn()).toBe(false)

    rig.placements[0]?.resolve({ written: 1, refused: [] })
    await flushed()
    expect(turn()).toBe(true)
  })

  it('waits for the files when the sandbox is already awake', async () => {
    for (const state of ['prepared', 'none'] as const) {
      const rig = seedRigOf(state)

      const seeding = rig.seed.beforeTurn({ entries: [ENTRY], preparedBefore: true })
      const turn = rig.settledOf(seeding)
      await flushed()
      expect(turn()).toBe(false)

      rig.placements[0]?.resolve({ written: 0, refused: ['plan.md is outside the folder'] })
      expect(await seeding).toEqual({
        ok: false,
        reason: 'could not place the attached context files: plan.md is outside the folder',
      })
    }
  })
})
