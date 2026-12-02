import { testRender } from '@opentui/react/test-utils'
import { describe, expect, test } from 'bun:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { EConfigLayer, encodeSettingValue, ESandboxType } from '@dltech/atlas-core'

import { frameShowing, frameWhen } from '../../ui/__tests__/waiting'
import type { ProjectChoice } from '../../ui/project-prompt-model'
import { teardown } from '../../ui/markdown/__tests__/harness'
import { ACCOUNT_FILE_VERSION, writeAccount, type AccountFile } from '../account/account-file'
import { AppNext, type SessionClientFactory } from '../app-next'
import { EOpenMode, type LaunchFlags } from '../launch-flags'
import type { GitRemote } from '../new-session'
import type { LayeredSettingsReply } from '../session-api'
import { fakeSessionClient, type FakeSessionClient } from './fake-session-client'

const API_URL = 'https://api.example.test'

const WITHIN = 15_000

const ACCOUNT: AccountFile = {
  version: ACCOUNT_FILE_VERSION,
  apiUrl: API_URL,
  email: 'dennis@example.test',
  token: 'token-1',
  preferences: {},
}

const launchOf = (model: string | null): LaunchFlags => ({
  open: { mode: EOpenMode.New },
  model,
})

const gitOf = (originUrl: string | null): GitRemote => ({
  readOriginUrl: async () => originUrl,
  remoteDefaultBranch: async () => 'main',
})

type Mounted = {
  client: () => FakeSessionClient | null
  setup: Awaited<ReturnType<typeof testRender>>
}

const PROJECT: ProjectChoice = {
  id: 'project-1',
  name: 'b',
  repo: 'a/b',
  updatedAt: '2026-11-01T00:00:00.000Z',
}

const projectLayersOf = (type: ESandboxType): LayeredSettingsReply['layers'] => [
  {
    layer: EConfigLayer.Project,
    owner: { id: PROJECT.id, name: PROJECT.name },
    values: [{ key: 'sandbox.type', value: encodeSettingValue(type), overriddenBy: null }],
  },
]

const mount = async (args: {
  launch: LaunchFlags
  git: GitRemote
  projects?: readonly ProjectChoice[]
  layers?: LayeredSettingsReply['layers']
}): Promise<Mounted> => {
  const home = mkdtempSync(join(tmpdir(), 'atlas-app-new-session-'))
  const accountPath = join(home, 'account.json')
  writeAccount({ path: accountPath, account: ACCOUNT })

  let held: FakeSessionClient | null = null
  const createClient: SessionClientFactory = (clientArgs) => {
    const client = fakeSessionClient({ onAuthLost: clientArgs.onAuthLost })
    client.setProjects(args.projects ?? [])
    client.setLayeredSettings(args.layers ?? [])
    held = client
    return client
  }

  const setup = await testRender(
    <AppNext
      accountPath={accountPath}
      initialAccount={ACCOUNT}
      apiUrl={API_URL}
      clientVersion="test"
      openUrl={() => undefined}
      createClient={createClient}
      onQuit={() => undefined}
      launch={args.launch}
      cwd="/clone"
      git={args.git}
    />,
    { width: 100, height: 30 },
  )

  await frameShowing({ setup, text: 'listing…', within: WITHIN })
  return { client: () => held, setup }
}

describe('the new-session screen', () => {
  test('a matching remote creates on the first message with no project prompt', async () => {
    const mounted = await mount({
      launch: launchOf('anthropic/claude-opus-5-5'),
      git: gitOf('git@github.com:a/b.git'),
      projects: [PROJECT],
    })

    try {
      mounted.client()?.pushCreated({ sessionId: 'session-made', mainThreadId: 'thread-1' })

      mounted.setup.mockInput.pressKey('n', { ctrl: true })
      await frameShowing({ setup: mounted.setup, text: 'new session', within: WITHIN })

      await mounted.setup.mockInput.typeText('hello')
      mounted.setup.mockInput.pressEnter()

      await frameShowing({ setup: mounted.setup, text: 'session-made', within: WITHIN })

      const calls = mounted.client()?.calls
      expect(calls?.createProject).toHaveLength(0)
      expect(calls?.createSession).toEqual([
        {
          projectId: 'project-1',
          model: 'anthropic/claude-opus-5-5',
          effort: 'medium',
          firstMessage: { text: 'hello' },
        },
      ])
    } finally {
      await teardown(mounted.setup)
    }
  })

  test('the project performance default reaches the header and is left to the server', async () => {
    const mounted = await mount({
      launch: launchOf('anthropic/claude-opus-5-5'),
      git: gitOf('git@github.com:a/b.git'),
      projects: [PROJECT],
      layers: projectLayersOf(ESandboxType.Performance),
    })

    try {
      mounted.client()?.pushCreated({ sessionId: 'session-made', mainThreadId: 'thread-1' })

      mounted.setup.mockInput.pressKey('n', { ctrl: true })
      await frameShowing({ setup: mounted.setup, text: 'ctrl+e Performance', within: WITHIN })

      await mounted.setup.mockInput.typeText('hello')
      mounted.setup.mockInput.pressEnter()

      await frameShowing({ setup: mounted.setup, text: 'session-made', within: WITHIN })

      expect(mounted.client()?.calls.createSession[0]?.sandboxType).toBeUndefined()
    } finally {
      await teardown(mounted.setup)
    }
  })

  test('ctrl+e sends a performance session over a VM default', async () => {
    const mounted = await mount({
      launch: launchOf('anthropic/claude-opus-5-5'),
      git: gitOf('git@github.com:a/b.git'),
      projects: [PROJECT],
    })

    try {
      mounted.client()?.pushCreated({ sessionId: 'session-made', mainThreadId: 'thread-1' })

      mounted.setup.mockInput.pressKey('n', { ctrl: true })
      await frameShowing({ setup: mounted.setup, text: 'ctrl+e VM', within: WITHIN })

      mounted.setup.mockInput.pressKey('e', { ctrl: true })
      await frameShowing({ setup: mounted.setup, text: 'ctrl+e Performance', within: WITHIN })

      await mounted.setup.mockInput.typeText('hello')
      mounted.setup.mockInput.pressEnter()

      await frameShowing({ setup: mounted.setup, text: 'session-made', within: WITHIN })

      expect(mounted.client()?.calls.createSession[0]?.sandboxType).toBe(ESandboxType.Performance)
    } finally {
      await teardown(mounted.setup)
    }
  })

  test('an unmatched remote opens the create drawer and the new project carries the session', async () => {
    const mounted = await mount({
      launch: launchOf(null),
      git: gitOf('git@github.com:no/such.git'),
    })

    try {
      mounted.client()?.pushCreated({ sessionId: 'session-made', mainThreadId: 'thread-1' })

      mounted.setup.mockInput.pressKey('n', { ctrl: true })
      await frameShowing({ setup: mounted.setup, text: 'new session', within: WITHIN })
      await frameShowing({ setup: mounted.setup, text: 'ctrl+e Default', within: WITHIN })

      await mounted.setup.mockInput.typeText('hello')
      mounted.setup.mockInput.pressEnter()

      await frameShowing({
        setup: mounted.setup,
        text: 'CREATE A PROJECT FOR THIS REPOSITORY',
        within: WITHIN,
      })
      mounted.setup.mockInput.pressEnter()

      await frameWhen({
        setup: mounted.setup,
        holds: () => (mounted.client()?.calls.createSession.length ?? 0) === 1,
        describe: 'the session to be created',
        within: WITHIN,
      })
      await frameShowing({ setup: mounted.setup, text: 'session-made', within: WITHIN })

      const calls = mounted.client()?.calls
      expect(calls?.createProject).toEqual([
        { name: 'such', repo: 'no/such', baseBranch: 'main', additionalRepos: [] },
      ])
      expect(calls?.createSession[0]?.projectId).toBe('project-1')
      expect(calls?.createSession[0]?.sandboxType).toBeUndefined()
    } finally {
      await teardown(mounted.setup)
    }
  })

  test('a project picked in the drawer shows the project default and sends nothing', async () => {
    const mounted = await mount({
      launch: launchOf(null),
      git: gitOf(null),
      projects: [PROJECT],
    })

    try {
      mounted.client()?.pushCreated({ sessionId: 'session-made', mainThreadId: 'thread-1' })

      mounted.setup.mockInput.pressKey('n', { ctrl: true })
      await frameShowing({ setup: mounted.setup, text: 'ctrl+e Default', within: WITHIN })

      await mounted.setup.mockInput.typeText('hello')
      mounted.setup.mockInput.pressEnter()

      await frameShowing({
        setup: mounted.setup,
        text: 'RUN THIS THREAD IN A PROJECT',
        within: WITHIN,
      })
      mounted.setup.mockInput.pressEnter()

      await frameWhen({
        setup: mounted.setup,
        holds: () => (mounted.client()?.calls.createSession.length ?? 0) === 1,
        describe: 'the session to be created',
        within: WITHIN,
      })
      await frameShowing({ setup: mounted.setup, text: 'session-made', within: WITHIN })

      const calls = mounted.client()?.calls
      expect(calls?.createSession[0]?.projectId).toBe(PROJECT.id)
      expect(calls?.createSession[0]?.sandboxType).toBeUndefined()
    } finally {
      await teardown(mounted.setup)
    }
  })

  test('ctrl+e before the project is picked carries the choice to the picked project', async () => {
    const mounted = await mount({
      launch: launchOf(null),
      git: gitOf(null),
      projects: [PROJECT],
    })

    try {
      mounted.client()?.pushCreated({ sessionId: 'session-made', mainThreadId: 'thread-1' })

      mounted.setup.mockInput.pressKey('n', { ctrl: true })
      await frameShowing({ setup: mounted.setup, text: 'ctrl+e Default', within: WITHIN })
      mounted.setup.mockInput.pressKey('e', { ctrl: true })
      await frameShowing({ setup: mounted.setup, text: 'ctrl+e Performance', within: WITHIN })

      await mounted.setup.mockInput.typeText('hello')
      mounted.setup.mockInput.pressEnter()

      await frameShowing({
        setup: mounted.setup,
        text: 'RUN THIS THREAD IN A PROJECT',
        within: WITHIN,
      })
      mounted.setup.mockInput.pressEnter()

      await frameWhen({
        setup: mounted.setup,
        holds: () => (mounted.client()?.calls.createSession.length ?? 0) === 1,
        describe: 'the session to be created',
        within: WITHIN,
      })

      const calls = mounted.client()?.calls
      expect(calls?.createSession[0]?.projectId).toBe(PROJECT.id)
      expect(calls?.createSession[0]?.sandboxType).toBe(ESandboxType.Performance)
    } finally {
      await teardown(mounted.setup)
    }
  })
})
