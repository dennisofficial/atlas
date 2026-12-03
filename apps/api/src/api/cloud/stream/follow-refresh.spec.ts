import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { ESessionStatus } from '@dltech/atlas-core'
import { db } from '@dltech/atlas-db'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import {
  ESandboxStatus,
  streamServerMessageSchema,
  type StreamServerMessage,
} from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import { BackgroundWork } from '../../../_core/ports/background-work'
import {
  Agent37InstanceStatus,
  type Agent37InstanceObservation,
} from '../../platform/sessions/agent37-instance-status'
import { Agent37StatusRefreshService } from '../../platform/sessions/agent37-status-refresh.service'
import { refreshedFollowFrames } from './follow-refresh'

const SESSION = 'ses_stream_refresh'
const USER = 'usr_stream_refresh'
const INSTANCE = 'ins_stream_refresh'
const AT = '2026-12-03T19:24:00.000Z'

class FakeInstanceStatus extends Agent37InstanceStatus {
  answer: Agent37InstanceObservation | undefined = undefined

  async read(): Promise<Agent37InstanceObservation | undefined> {
    return this.answer
  }
}

class RecordingBackgroundWork extends BackgroundWork {
  private readonly work: Promise<unknown>[] = []

  keepAlive(work: Promise<unknown>): void {
    this.work.push(work)
  }

  async settled(): Promise<void> {
    for (;;) {
      const work = [...this.work]
      await Promise.all(work)
      if (work.length === this.work.length) return
    }
  }
}

const viewFrameOf = (status: ESandboxStatus): StreamServerMessage =>
  streamServerMessageSchema.parse({
    type: 'view',
    id: 'sub-1',
    name: 'session',
    at: 1,
    value: {
      at: 1,
      status: {
        state: ESessionStatus.Thinking,
        lease: { epoch: 1, holderHostId: null, live: false },
        sandbox: { status, at: AT },
      },
      context: null,
      spend: {
        rows: [],
        tally: {
          inputTokens: 0,
          outputTokens: 0,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          uncachedInputTokens: 0,
          costUsd: null,
        },
      },
      compute: { costUsd: null, running: false, tick: null },
      checkouts: { repos: [], primary: null },
      pullRequests: [],
      subscriptions: [],
      pluginViews: {},
    },
  })

const framesOf = async function* (
  frames: readonly StreamServerMessage[],
): AsyncGenerator<StreamServerMessage> {
  for (const frame of frames) yield frame
}

const drain = async (
  frames: AsyncGenerator<StreamServerMessage>,
): Promise<StreamServerMessage[]> => {
  const out: StreamServerMessage[] = []
  for await (const frame of frames) out.push(frame)
  return out
}

describe('refreshedFollowFrames', () => {
  it('reads agent37 for a view that still reports a transitional status', async () => {
    const refreshed: string[] = []
    const frames = await drain(
      refreshedFollowFrames({
        frames: framesOf([viewFrameOf(ESandboxStatus.Waking)]),
        sessionId: SESSION,
        refresh: ({ sessionId }) => refreshed.push(sessionId),
      }),
    )

    expect(refreshed).toEqual([SESSION])
    expect(frames).toHaveLength(1)
  })

  it('reads agent37 on every pong while the stream is transitional', async () => {
    const refreshed: string[] = []
    await drain(
      refreshedFollowFrames({
        frames: framesOf([viewFrameOf(ESandboxStatus.Waking), { type: 'pong' }, { type: 'pong' }]),
        sessionId: SESSION,
        refresh: ({ sessionId }) => refreshed.push(sessionId),
      }),
    )

    expect(refreshed).toEqual([SESSION, SESSION, SESSION])
  })

  it('stops reading once a view reports a settled status', async () => {
    const refreshed: string[] = []
    await drain(
      refreshedFollowFrames({
        frames: framesOf([
          viewFrameOf(ESandboxStatus.Waking),
          viewFrameOf(ESandboxStatus.Running),
          { type: 'pong' },
        ]),
        sessionId: SESSION,
        refresh: ({ sessionId }) => refreshed.push(sessionId),
      }),
    )

    expect(refreshed).toEqual([SESSION])
  })

  it('keeps reading on pong after a prompts frame, which carries no pod state', async () => {
    const refreshed: string[] = []
    const promptsFrame = streamServerMessageSchema.parse({
      type: 'view',
      id: 'sub-2',
      name: 'prompts',
      at: 2,
      value: { prompts: [] },
    })
    await drain(
      refreshedFollowFrames({
        frames: framesOf([viewFrameOf(ESandboxStatus.Waking), promptsFrame, { type: 'pong' }]),
        sessionId: SESSION,
        refresh: ({ sessionId }) => refreshed.push(sessionId),
      }),
    )

    expect(refreshed).toEqual([SESSION, SESSION])
  })

  it('passes every frame through untouched when no refresh is mounted', async () => {
    const frames = await drain(
      refreshedFollowFrames({
        frames: framesOf([viewFrameOf(ESandboxStatus.Waking), { type: 'pong' }]),
        sessionId: SESSION,
        refresh: undefined,
      }),
    )

    expect(frames.map((frame) => frame.type)).toEqual(['view', 'pong'])
  })
})

describe('refreshedFollowFrames with a missed webhook', () => {
  useTestDatabase()

  it('replaces a waking status with the running one agent37 reports', async () => {
    const plane = new ControlPlane({ store: new PostgresControlStore(db) })
    await db.orm.public.Session.create({
      id: SESSION,
      userId: USER,
      mainThreadId: `thr_${SESSION}`,
      nextInboxId: 1,
      createdAt: new Date(AT),
      modelRef: 'anthropic/claude-haiku-4-5',
      modelEffort: 'medium',
      modelFast: false,
      credentialSource: 'platform',
      sandboxInstanceId: INSTANCE,
    })
    await plane.setSandboxStatus({
      sandboxInstanceId: INSTANCE,
      status: ESandboxStatus.Waking,
      at: new Date(Date.now() - 25_000).toISOString(),
    })
    const instances = new FakeInstanceStatus()
    instances.answer = { status: ESandboxStatus.Running }
    const background = new RecordingBackgroundWork()
    const service = new Agent37StatusRefreshService(plane, instances, background)

    await drain(
      refreshedFollowFrames({
        frames: framesOf([viewFrameOf(ESandboxStatus.Waking), { type: 'pong' }]),
        sessionId: SESSION,
        refresh: ({ sessionId }) => service.refreshSessionIfStale({ sessionId }),
      }),
    )
    await background.settled()

    expect((await plane.readSession({ sessionId: SESSION }))?.sandboxStatus).toBe(
      ESandboxStatus.Running,
    )
  })
})
