import { describe, expect, it } from 'bun:test'
import { composeCommands } from '@dltech/atlas-commands'
import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import {
  chainEvents,
  ECompactionAnchor,
  ELane,
  EMPTY_VISIBILITY,
  recordEventSchema,
  stepVisibility,
  toCallId,
  toRunId,
  toThreadId,
  visibleWithin,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { FakeMediaStore } from '@dltech/atlas-media/testing'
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

const said = (text: string): RecordEventBody => ({ type: 'user-said', text })
const answered = (text: string): RecordEventBody => ({
  type: 'assistant-said',
  parts: [{ type: 'text', text }],
})
const summarised = (fromSeq: number, throughSeq: number): RecordEventBody => ({
  type: 'history-summarised',
  fromSeq,
  throughSeq,
  anchor: ECompactionAnchor.Prefix,
  summary: 'earlier work',
})

const SUMMARISED: RecordEventBody[] = [
  said('a'),
  answered('x'),
  said('b'),
  answered('y'),
  said('c'),
  summarised(1, 4),
  said('d'),
]

const REWOUND: RecordEventBody[] = [
  said('a'),
  said('b'),
  summarised(1, 2),
  said('c'),
  { type: 'history-rewound', toSeq: 1 },
]

const seqOf = (event: Record<string, unknown>): number => {
  const seq = Reflect.get(event, 'seq')
  return typeof seq === 'number' ? seq : -1
}

const reparsed = (events: readonly Record<string, unknown>[]): RecordEvent[] =>
  events.map((event) => recordEventSchema.parse(event))

describe('SessionsService events and the transcript', () => {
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

  const seed = async (bodies: readonly RecordEventBody[]) => {
    const { plane, service } = setup()
    const created = await service.create({ userId: 'user-a', projectId: 'proj-a' })
    const lease = await plane.grant({ sessionId: created.sessionId, hostId: 9001 })
    const events = chainEvents({
      threadId: toThreadId(created.mainThreadId),
      runId: toRunId('run-1'),
      epoch: lease.epoch,
      at: NOW,
      bodies,
    })
    const outcome = await plane.append({
      threadId: created.mainThreadId,
      epoch: lease.epoch,
      events,
    })
    if (!outcome.ok) throw new Error('append refused')
    return {
      plane,
      service,
      sessionId: created.sessionId,
      threadId: created.mainThreadId,
      events,
    }
  }

  it('serves the rows the operator sees, including the ones a summary covers', async () => {
    const { plane, service, sessionId, threadId } = await seed(SUMMARISED)

    const page = await service.events({ userId: 'user-a', sessionId })

    expect(page.events.map(seqOf)).toEqual([1, 2, 3, 4, 5, 6, 7])
    const agent = await plane.readEvents({ threadId, afterSeq: 0, limit: 100, visible: true })
    expect(agent.events.map((event) => event.seq)).toEqual([5, 6, 7])
  })

  it('walks every row exactly once through afterSeq paging', async () => {
    const { service, sessionId } = await seed(SUMMARISED)

    const seen: number[] = []
    let afterSeq = 0
    for (let pageNumber = 0; pageNumber < 10; pageNumber += 1) {
      const page = await service.events({ userId: 'user-a', sessionId, afterSeq, limit: 2 })
      seen.push(...page.events.map(seqOf))
      if (page.next === undefined) break
      expect(page.next).toBeGreaterThan(afterSeq)
      afterSeq = page.next
    }

    expect(seen).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('keeps an installed client paging when a page holds only rows it hides', async () => {
    const { service, sessionId, events } = await seed(SUMMARISED)
    const state = events.reduce(stepVisibility, EMPTY_VISIBILITY)

    const pages: number[][] = []
    const visible: number[] = []
    let afterSeq = 0
    for (let pageNumber = 0; pageNumber < 10; pageNumber += 1) {
      const page = await service.events({ userId: 'user-a', sessionId, afterSeq, limit: 2 })
      pages.push(page.events.map(seqOf))
      visible.push(
        ...visibleWithin({ state, events: reparsed(page.events) }).map((event) => event.seq),
      )
      if (page.next === undefined) break
      expect(page.next).toBeGreaterThan(afterSeq)
      afterSeq = page.next
    }

    expect(pages[0]).toEqual([1, 2])
    expect(pages.every((page) => page.length > 0)).toBe(true)
    expect(visible).toEqual([5, 6, 7])
  })

  it('drops a row a rewind removed, even when a summary covered it', async () => {
    const { service, sessionId } = await seed(REWOUND)

    const page = await service.events({ userId: 'user-a', sessionId })

    expect(page.events.map(seqOf)).toEqual([1])
  })

  it('leaves the envelope copy of a tool result out of the page', async () => {
    const { service, sessionId } = await seed([
      {
        type: 'tool-result',
        callId: toCallId('call-1'),
        name: 'bash',
        output: { stdout: 'ran' },
        modelText: 'ran',
        envelopeLane: ELane.Untrusted,
        envelopeBody: 'ran',
      },
    ])

    const page = await service.events({ userId: 'user-a', sessionId })

    expect(page.events[0]).toMatchObject({ output: { stdout: 'ran' }, modelText: 'ran' })
    expect(JSON.stringify(page.events)).not.toContain('envelopeBody')
  })
})
