import { describe, expect, it } from 'bun:test'
import { testRender } from '@opentui/react/test-utils'

import type { RepoTrackingNotice } from '@dltech/atlas-core'

import { teardown } from '../markdown/__tests__/harness'

import { MAIN_LABEL, Threads, THREADS_HEADING } from '../components/threads'
import { loadingThreads, threadRows, withChips, withThreads } from '../threads-model'
import { EThreadFocus, POLLED_LABEL, POLLING_NOTICE_TEXT, threadChipsOf } from '../thread-polling'
import { frameOf } from './transcript-fixture'

const WIDTH = 110

const NOW = new Date('2026-08-25T12:00:00.000Z').getTime()

const state = () =>
  withThreads({
    state: loadingThreads({ now: NOW }),
    rows: threadRows({
      activeThreadId: 'thread-b',
      threads: [
        { id: 'thread-a', title: 'the auth overlay', updatedAt: '2026-08-25T11:58:00.000Z' },
        {
          id: 'thread-b',
          title: 'drawer work',
          updatedAt: '2026-08-25T10:30:00.000Z',
          worktree: { path: '/repo/.worktrees/drawer', branch: 'dennis/drawer' },
        },
      ],
    }),
  })

const framed = (nodeState = state()): Promise<string> =>
  frameOf(
    <Threads
      width={WIDTH}
      state={nodeState}
      overlay
      onPick={() => {}}
      onDismiss={() => {}}
      onQueryChange={() => {}}
      onInstallNotice={() => {}}
      onDismissNotice={() => {}}
    />,
    WIDTH,
  )

const NOTICE: RepoTrackingNotice = {
  repoFullName: 'hannibalai/lotus-maintainer',
  installUrl: 'https://github.com/apps/atlas/installations/new',
}

const POLLED_ROW = {
  repo: 'hannibalai/lotus-maintainer',
  number: 63,
  checks: { running: 0, passed: 1, failed: 0 },
}

const polled = (args: { notice?: RepoTrackingNotice | undefined; focus?: EThreadFocus } = {}) => {
  const rows = threadRows({
    activeThreadId: '',
    threads: [
      { id: 'thread-a', title: 'Agent SDK Updates', updatedAt: '2026-08-25T11:58:00.000Z' },
    ],
  }).map((row) => ({ ...row, groupKey: 'lotus', pullRequest: POLLED_ROW }))

  return withChips({
    state: withThreads({
      state: {
        ...loadingThreads({ now: NOW }),
        focus: args.focus ?? EThreadFocus.Rows,
        groups: [
          {
            key: 'lotus',
            label: 'lotus-maintainer',
            unreadCount: 0,
            rowCount: 1,
            firstThreadId: 'thread-a',
            repos: ['hannibalai/lotus-maintainer'],
            ...(args.notice === undefined ? {} : { notice: args.notice }),
          },
        ],
      },
      rows,
    }),
    chips: new Map([
      ['thread-a', threadChipsOf({ pullRequest: POLLED_ROW, polled: args.notice !== undefined })],
    ]),
  })
}

describe('the conversations drawer', () => {
  it('heads the drawer and names each conversation', async () => {
    const frame = await framed()

    expect(frame).toContain(THREADS_HEADING.toUpperCase())
    expect(frame).toContain('the auth overlay')
    expect(frame).toContain('drawer work')
  })

  it('names the main tree for a thread that never took a worktree', async () => {
    expect(await framed()).toContain(MAIN_LABEL)
  })

  it('names the branch of the worktree a thread is standing in', async () => {
    expect(await framed()).toContain('⑂ dennis/drawer')
  })

  it('marks the conversation already on screen', async () => {
    expect(await framed()).toContain('(current)')
  })

  it('pins the pull request pill to the place line of the row it belongs to', async () => {
    const chipped = withChips({
      state: state(),
      chips: new Map([['thread-b', [{ label: '#401', ground: '#000', ink: '#fff' }]]]),
    })
    const frame = await framed(chipped)

    expect(frame.split('\n').find((line) => line.includes('⑂ dennis/drawer'))).toContain('#401')
    expect(frame.split('\n').find((line) => line.includes('⌂ main'))).not.toContain('#401')
  })

  it('keeps the name and the last touch on the first line', async () => {
    const frame = await framed()
    const row = frame.split('\n').find((line) => line.includes('the auth overlay'))

    expect(row).toContain('2m ago')
    expect(row).not.toContain('⌂ main')
  })

  it('keeps the filter line and the hints', async () => {
    const frame = await framed()

    expect(frame).toContain('type to filter')
    expect(frame).toContain('open')
  })

  it('types into a real input, so editing keeps up with held keys and pastes', async () => {
    let query = ''
    const setup = await testRender(
      <box flexDirection="column" width={WIDTH} height={30}>
        <Threads
          width={WIDTH}
          state={state()}
          overlay
          onPick={() => {}}
          onDismiss={() => {}}
          onQueryChange={(next) => {
            query = next
          }}
          onInstallNotice={() => {}}
          onDismissNotice={() => {}}
        />
      </box>,
      { width: WIDTH, height: 30 },
    )
    try {
      await setup.mockInput.typeText('auth')
      await setup.flush()

      expect(query).toBe('auth')
    } finally {
      await teardown(setup)
    }
  })

  it('clears the query on cmd+backspace', async () => {
    let query = ''
    const setup = await testRender(
      <box flexDirection="column" width={WIDTH} height={30}>
        <Threads
          width={WIDTH}
          state={state()}
          overlay
          onPick={() => {}}
          onDismiss={() => {}}
          onQueryChange={(next) => {
            query = next
          }}
          onInstallNotice={() => {}}
          onDismissNotice={() => {}}
        />
      </box>,
      { width: WIDTH, height: 30 },
    )
    try {
      await setup.mockInput.typeText('auth')
      await setup.flush()
      setup.mockInput.pressBackspace({ super: true })
      await setup.flush()

      expect(query).toBe('')
    } finally {
      await teardown(setup)
    }
  })

  it('scrolls the list itself when the rows outgrow it', async () => {
    const many = withThreads({
      state: loadingThreads({ now: NOW }),
      rows: threadRows({
        activeThreadId: '',
        threads: Array.from({ length: 30 }, (_, at) => ({
          id: `thread-${String(at).padStart(2, '0')}`,
          title: `conversation ${at}`,
          updatedAt: '2026-08-25T11:58:00.000Z',
        })),
      }),
    })
    const frame = await framed(many)

    expect(frame).toContain('conversation 0')
    expect(frame).not.toContain('conversation 29')
  })

  it('puts the polling notice and its actions under the project name', async () => {
    const frame = await framed(polled({ notice: NOTICE }))
    const lines = frame.split('\n')
    const head = lines.findIndex((line) => line.includes('lotus-maintainer'))

    expect(lines[head + 1]).toContain(POLLING_NOTICE_TEXT)
    expect(lines[head + 2]).toContain('[Install Atlas GitHub App]')
    expect(lines[head + 2]).toContain('[Dismiss]')
  })

  it('leaves the notice out of a project the API no longer recommends it for', async () => {
    const frame = await framed(polled())

    expect(frame).not.toContain(POLLING_NOTICE_TEXT)
    expect(frame).not.toContain('[Install Atlas GitHub App]')
  })

  it('tells the drawer keys apart once the hands are on the actions', async () => {
    const walking = await framed(polled({ notice: NOTICE }))

    expect(walking).toContain('actions')

    const onActions = await framed(polled({ notice: NOTICE, focus: EThreadFocus.Notice }))
    expect(onActions).toContain('select')
    expect(onActions).toContain('conversations')
  })

  it('reads the pull request number, its checks and the polled tag on the place line', async () => {
    const frame = await framed(polled({ notice: NOTICE }))
    const line = frame.split('\n').find((entry) => entry.includes('#63'))

    expect(line).toContain('1✓')
    expect(line).toContain(POLLED_LABEL)
    expect(line).toContain(MAIN_LABEL)
  })
})
