import { describe, expect, test } from 'bun:test'

import {
  EBacklogActor,
  EBacklogEntryKind,
  EBacklogPullRequestState,
  EBacklogState,
} from '@dltech/atlas-core'
import type { BacklogItemView } from '@dltech/atlas-protocol'

import { frameShowing, frameWhen } from '../../ui/__tests__/waiting'
import { teardown } from '../../ui/markdown/__tests__/harness'
import { openSession, WITHIN, type Mounted } from './app-next-harness'
import { backlogItemFixture, backlogSummaryFixture } from './backlog-fixture'
import type { FakeSessionClient } from './fake-session-client'
import { sessionRowFixture } from './view-fixture'

const FLAKY = backlogItemFixture({
  number: 3,
  state: EBacklogState.InReview,
  sessionId: 'session-holder',
  holderTitle: 'Flake hunt',
  pullRequest: { repo: 'acme/app', number: 7, state: EBacklogPullRequestState.Open },
})

const QUESTION = backlogItemFixture({
  number: 5,
  title: 'Retire the old webhook',
  state: EBacklogState.NeedsDecision,
  problem: 'Two webhooks write the same row.',
  evidence: 'Both ran at 10:02.',
  decision: {
    question: 'Drop the old webhook?',
    options: ['Drop it', 'Keep it'],
    recommended: 'Drop it',
    why: 'Nothing else reads it.',
    askedAt: '2027-01-01T10:00:00.000Z',
    askedBy: 'session-asker',
    answer: null,
  },
  sessions: {
    found: null,
    asked: { sessionId: 'session-asker', title: 'Webhook audit' },
    worked: null,
  },
})

const HISTORY = [
  {
    kind: EBacklogEntryKind.Asked,
    actor: EBacklogActor.Session,
    sessionId: 'session-asker',
    sessionTitle: 'Webhook audit',
    note: 'Drop the old webhook?',
    at: '2027-01-01T10:00:00.000Z',
  },
]

const seed = (args: { client: FakeSessionClient; items: readonly BacklogItemView[] }): void => {
  args.client.backlog.set({
    list: { items: args.items.map(backlogSummaryFixture), total: args.items.length },
    items: args.items.map((item) => ({ item, entries: HISTORY })),
  })
}

const openBacklog = async (args: {
  configure: (client: FakeSessionClient) => void
  projectId?: string | null
  width?: number
  height?: number
}): Promise<Mounted> => {
  const projectId = args.projectId === undefined ? 'project-one' : args.projectId
  const mounted = await openSession({
    rows: [sessionRowFixture({ projectId })],
    configure: args.configure,
    ...(args.width === undefined ? {} : { width: args.width }),
    ...(args.height === undefined ? {} : { height: args.height }),
  })
  await mounted.setup.mockInput.typeText('/backlog')
  mounted.setup.mockInput.pressEnter()
  return mounted
}

const showing = (mounted: Mounted, text: string): Promise<string> =>
  frameShowing({ setup: mounted.setup, text, within: WITHIN })

const clientOf = (mounted: Mounted): FakeSessionClient => {
  const client = mounted.client()
  if (client === null) throw new Error('the client never opened')
  return client
}

describe('/backlog', () => {
  test.each([80, 160])(
    'lists the decisions first, opens an item and goes back at %i columns',
    async (width) => {
      const mounted = await openBacklog({
        width,
        height: 24,
        configure: (client) => seed({ client, items: [FLAKY, QUESTION] }),
      })

      try {
        const list = await showing(mounted, 'Retire the old webhook')
        expect(list).toContain('1 to decide · 2 open')
        expect(list.indexOf('#5')).toBeLessThan(list.indexOf('#3'))
        expect(list).toContain('needs decision')
        expect(list).toContain('in review · held by Flake hunt · acme/app#7')

        mounted.setup.mockInput.pressEnter()
        const detail = await showing(mounted, 'Two webhooks write the same row.')
        expect(detail).toContain('Both ran at 10:02.')
        expect(detail).not.toContain('Webhook audit asked: Drop the old webhook?')

        for (let presses = 0; presses < 12; presses += 1) mounted.setup.mockInput.pressArrow('down')
        const scrolled = await showing(mounted, 'Webhook audit asked: Drop the old webhook?')
        expect(scrolled).toContain('· Drop it  (recommended)')
        expect(scrolled).toContain('· Keep it')
        expect(scrolled).toContain('Answer it in the web, Mac or iPhone app.')
        expect(scrolled).toContain('Webhook audit · asked')

        mounted.setup.mockInput.pressEscape()
        await showing(mounted, '1 to decide · 2 open')

        mounted.setup.mockInput.pressEscape()
        await frameWhen({
          setup: mounted.setup,
          holds: () => !mounted.setup.captureCharFrame().includes('to decide'),
          within: WITHIN,
          describe: 'the panel to close',
        })
      } finally {
        await teardown(mounted.setup)
      }
    },
    60_000,
  )

  test('reads again when its own project changes, and not for another one', async () => {
    const mounted = await openBacklog({
      configure: (client) => seed({ client, items: [FLAKY] }),
    })

    try {
      await showing(mounted, '1 open')
      const client = clientOf(mounted)
      const reads = client.backlog.calls.list

      seed({ client, items: [FLAKY, QUESTION] })
      client.pushBacklogChanged('project-other')
      expect(client.backlog.calls.list).toBe(reads)

      client.pushBacklogChanged('project-one')
      await showing(mounted, 'Retire the old webhook')
    } finally {
      await teardown(mounted.setup)
    }
  }, 60_000)

  test('shows a failed read and retries it with r', async () => {
    const mounted = await openBacklog({
      configure: (client) => {
        seed({ client, items: [FLAKY] })
        client.backlog.refuse('the api is away')
      },
    })

    try {
      const failed = await showing(mounted, 'Could not read the backlog: the api is away')
      expect(failed).toContain('r retry')

      clientOf(mounted).backlog.refuse(null)
      mounted.setup.mockInput.pressKey('r')
      await showing(mounted, 'Fix the flaky handoff spec')
    } finally {
      await teardown(mounted.setup)
    }
  }, 60_000)

  test('says what an empty backlog is for', async () => {
    const mounted = await openBacklog({ configure: () => undefined })

    try {
      await showing(mounted, 'Nothing on the backlog yet.')
    } finally {
      await teardown(mounted.setup)
    }
  }, 60_000)

  test('asks for the project of a session that is not in the live list', async () => {
    const mounted = await openSession({
      rows: [sessionRowFixture({ projectId: 'project-one' })],
      configure: (client) => {
        seed({ client, items: [FLAKY] })
        client.api.sessionById = async () => sessionRowFixture({ projectId: 'project-one' })
      },
    })

    try {
      clientOf(mounted).pushRows([sessionRowFixture({ sessionId: 'session-other', title: 'x' })])
      await mounted.setup.mockInput.typeText('/backlog')
      mounted.setup.mockInput.pressEnter()
      await showing(mounted, 'Fix the flaky handoff spec')
    } finally {
      await teardown(mounted.setup)
    }
  }, 60_000)

  test('says that a session without a project has no backlog', async () => {
    const mounted = await openBacklog({ projectId: null, configure: () => undefined })

    try {
      await showing(mounted, 'This session has no project')
      expect(clientOf(mounted).backlog.calls.list).toBe(0)
    } finally {
      await teardown(mounted.setup)
    }
  }, 60_000)
})
