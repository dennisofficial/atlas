import { testRender } from '@opentui/react/test-utils'
import { describe, expect, test } from 'bun:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { SessionSummary } from '@dltech/atlas-protocol'

import { frameShowing, frameWhen } from '../../ui/__tests__/waiting'
import { teardown } from '../../ui/markdown/__tests__/harness'
import { ACCOUNT_FILE_VERSION, writeAccount, type AccountFile } from '../account/account-file'
import { AppNext, type SessionClientFactory } from '../app-next'
import type { ProjectCommitRow } from '../session-projects-api'
import type { ProjectChoice } from '../../ui/project-prompt-model'
import { fakeSessionClient, type FakeSessionClient } from './fake-session-client'

const API_URL = 'https://api.example.test'

const ACCOUNT: AccountFile = {
  version: ACCOUNT_FILE_VERSION,
  apiUrl: API_URL,
  email: 'dennis@example.test',
  token: 'token-1',
  preferences: {},
}

const WITHIN = 15_000

const archivedOf = (args: {
  sessionId: string
  title: string
  excerpt?: string
  sandboxRemoved?: boolean
}): SessionSummary => ({
  sessionId: args.sessionId,
  projectId: null,
  title: args.title,
  naming: false,
  mainThreadId: 'thread-1',
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-02T00:00:00.000Z',
  archivedAt: '2026-11-03T00:00:00.000Z',
  model: { ref: 'claude-sonnet-4-5', effort: 'high', fast: false },
  ...(args.excerpt === undefined ? {} : { excerpt: args.excerpt }),
  ...(args.sandboxRemoved === undefined ? {} : { sandboxRemoved: args.sandboxRemoved }),
})

const COMMIT: ProjectCommitRow = {
  sha: 'abcdef0123456789',
  subject: 'fix(control): keep digests ordered',
  authors: [{ name: 'Dennis', avatarUrl: null }],
  committedAt: '2026-12-15T00:00:00.000Z',
  verified: true,
  checks: 'passing',
  url: 'https://github.com/o/r/commit/abcdef0123456789',
}

const mount = async (args: {
  archived?: readonly SessionSummary[]
  commits?: readonly ProjectCommitRow[]
  projects?: readonly ProjectChoice[]
  onQuit?: () => void
}): Promise<{
  client: () => FakeSessionClient | null
  setup: Awaited<ReturnType<typeof testRender>>
}> => {
  const home = mkdtempSync(join(tmpdir(), 'atlas-app-archive-'))
  const accountPath = join(home, 'account.json')
  writeAccount({ path: accountPath, account: ACCOUNT })

  let held: FakeSessionClient | null = null
  const createClient: SessionClientFactory = (clientArgs) => {
    held = fakeSessionClient({
      onAuthLost: clientArgs.onAuthLost,
      archived: args.archived ?? [],
      commits: args.commits ?? [],
      commitsUrl: args.commits === undefined ? null : 'https://github.com/o/r/commits/main',
    })
    held.setProjects([...(args.projects ?? [])])
    return held
  }

  const setup = await testRender(
    <AppNext
      accountPath={accountPath}
      initialAccount={ACCOUNT}
      apiUrl={API_URL}
      clientVersion="test"
      openUrl={() => undefined}
      createClient={createClient}
      onQuit={args.onQuit ?? (() => undefined)}
    />,
    { width: 100, height: 30 },
  )

  await frameShowing({ setup, text: 'listing…', within: WITHIN })
  return { client: () => held, setup }
}

describe('the archived conversations drawer', () => {
  test('ctrl+e lists archived sessions with their excerpt and removed sandbox', async () => {
    const mounted = await mount({
      archived: [
        archivedOf({
          sessionId: 'sess-archived',
          title: 'rotate the vendor keys',
          excerpt: 'the rotation script failed',
          sandboxRemoved: true,
        }),
      ],
    })

    try {
      mounted.setup.mockInput.pressKey('e', { ctrl: true })

      const frame = await frameShowing({
        setup: mounted.setup,
        text: 'ARCHIVED CONVERSATIONS',
        within: WITHIN,
      })
      expect(frame).toContain('rotate the vendor keys')
      expect(frame).toContain('the rotation script failed')
      expect(frame).toContain('sandbox removed')
      expect(frame).toContain('all projects')
      expect(mounted.client()?.calls.searchArchived[0]).toMatchObject({ archivedOnly: true })
    } finally {
      await teardown(mounted.setup)
    }
  })

  test('keeps the selected archive row in view past the first screen', async () => {
    const mounted = await mount({
      archived: Array.from({ length: 15 }, (_, index) =>
        archivedOf({
          sessionId: `row-${index}`,
          title: `Notes ${index}`,
          excerpt: 'Release details',
        }),
      ),
    })
    try {
      mounted.setup.mockInput.pressKey('e', { ctrl: true })
      await frameShowing({ setup: mounted.setup, text: 'Notes 0', within: WITHIN })
      for (let i = 0; i < 14; i++) mounted.setup.mockInput.pressArrow('down')
      await frameShowing({ setup: mounted.setup, text: 'Notes 14', within: WITHIN })
    } finally {
      await teardown(mounted.setup)
    }
  })

  test('ctrl+u restores the picked conversation and drops it from the results', async () => {
    const mounted = await mount({
      archived: [archivedOf({ sessionId: 'sess-archived', title: 'rotate the vendor keys' })],
    })

    try {
      mounted.setup.mockInput.pressKey('e', { ctrl: true })
      await frameShowing({ setup: mounted.setup, text: 'rotate the vendor keys', within: WITHIN })

      mounted.setup.mockInput.pressKey('u', { ctrl: true })

      await frameWhen({
        setup: mounted.setup,
        holds: (next) => next.includes('No archived conversation matches that.'),
        within: WITHIN,
      })
      expect(mounted.client()?.calls.restore).toEqual(['sess-archived'])
      expect(mounted.client()?.calls.archive).toEqual([
        { sessionId: 'sess-archived', archived: false },
      ])
    } finally {
      await teardown(mounted.setup)
    }
  })
})

describe('the archived drawer keys', () => {
  test('escape closes the drawer without quitting', async () => {
    let quits = 0
    const mounted = await mount({
      archived: [archivedOf({ sessionId: 'sess-archived', title: 'rotate the vendor keys' })],
      onQuit: () => {
        quits += 1
      },
    })

    try {
      mounted.setup.mockInput.pressKey('e', { ctrl: true })
      await frameShowing({ setup: mounted.setup, text: 'ARCHIVED CONVERSATIONS', within: WITHIN })

      mounted.setup.mockInput.pressEscape()

      await frameWhen({
        setup: mounted.setup,
        holds: (next) => !next.includes('ARCHIVED CONVERSATIONS'),
        within: WITHIN,
      })
      expect(quits).toBe(0)
    } finally {
      await teardown(mounted.setup)
    }
  })

  test('ctrl+p cycles the project scope and ctrl+k opens that project commits', async () => {
    const mounted = await mount({
      archived: [archivedOf({ sessionId: 'sess-archived', title: 'rotate the vendor keys' })],
      commits: [COMMIT],
      projects: [
        { id: 'alpha', name: 'Alpha project', repo: 'o/r', updatedAt: '2026-11-01T00:00:00.000Z' },
      ],
    })

    try {
      mounted.setup.mockInput.pressKey('e', { ctrl: true })
      await frameShowing({ setup: mounted.setup, text: 'in all projects', within: WITHIN })

      mounted.setup.mockInput.pressKey('p', { ctrl: true })

      const scoped = await frameShowing({
        setup: mounted.setup,
        text: 'in Alpha project',
        within: WITHIN,
      })
      expect(scoped).toContain('in Alpha project')
      expect(mounted.client()?.calls.searchArchived.at(-1)).toMatchObject({
        archivedOnly: true,
        projectId: 'alpha',
      })

      mounted.setup.mockInput.pressKey('k', { ctrl: true })

      await frameShowing({ setup: mounted.setup, text: 'RECENT COMMITS', within: WITHIN })
      expect(mounted.client()?.calls.recentCommits).toEqual([{ projectId: 'alpha' }])
      mounted.setup.mockInput.pressEscape()
      await frameWhen({
        setup: mounted.setup,
        holds: (frame) =>
          frame.includes('ARCHIVED CONVERSATIONS') && !frame.includes('RECENT COMMITS'),
        within: WITHIN,
      })
    } finally {
      await teardown(mounted.setup)
    }
  })
})

describe('the recent commits drawer', () => {
  test('ctrl+k shows the branch commits with authors and checks state', async () => {
    const mounted = await mount({
      commits: [COMMIT],
      projects: [
        { id: 'alpha', name: 'Alpha project', repo: 'o/r', updatedAt: '2026-11-01T00:00:00.000Z' },
      ],
    })

    try {
      mounted.client()?.pushRows([
        {
          sessionId: 'session-a',
          projectId: 'alpha',
          title: 'alpha work',
          naming: false,
          mainThreadId: 'thread-1',
          createdAt: '2026-11-01T00:00:00.000Z',
          updatedAt: '2026-11-01T00:00:00.000Z',
          archivedAt: null,
          model: { ref: 'claude-sonnet-4-5', effort: 'high', fast: false },
        },
      ])

      await frameShowing({ setup: mounted.setup, text: 'alpha work', within: WITHIN })
      mounted.setup.mockInput.pressKey('k', { ctrl: true })

      const frame = await frameShowing({
        setup: mounted.setup,
        text: 'RECENT COMMITS',
        within: WITHIN,
      })
      expect(frame).toContain('abcdef0')
      expect(frame).toContain('fix(control): keep digests ordered')
      expect(frame).toContain('Dennis')
      expect(frame).toContain('passing')
      expect(mounted.client()?.calls.recentCommits).toEqual([{ projectId: 'alpha' }])
    } finally {
      await teardown(mounted.setup)
    }
  })
})
