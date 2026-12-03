import { describe, expect, test } from 'bun:test'

import {
  EClientAction,
  ECommandEntryKind,
  ECommandGroup,
  ECommandSource,
  type CommandEntry,
} from '@dltech/atlas-commands'
import type { JsonValue } from '@dltech/atlas-core'

import { frameSettled, frameShowing, frameWhen } from '../../ui/__tests__/waiting'
import { teardown } from '../../ui/markdown/__tests__/harness'
import { openSession, WITHIN, type Mounted } from './app-next-harness'

const COMMANDS: readonly CommandEntry[] = [
  {
    name: 'artifacts',
    summary: 'artifacts summary',
    group: ECommandGroup.Workspace,
    kind: ECommandEntryKind.Command,
    source: ECommandSource.Builtin,
    opens: EClientAction.Artifacts,
  },
]

const run = async (
  mounted: Awaited<ReturnType<typeof openSession>>,
  name: string,
): Promise<void> => {
  await mounted.setup.mockInput.typeText(`/${name}`)
  mounted.setup.mockInput.pressEnter()
}

const ARTIFACT = {
  subdomain: 'budget',
  name: 'Budget',
  url: 'https://budget.byatlas.site',
  status: 'ready' as const,
  updatedAt: '2026-12-03T00:00:00.000Z',
}

const openArtifacts = async (args: {
  opened: string[]
  data: Readonly<Record<string, Readonly<Record<string, JsonValue>>>>
}): Promise<Mounted> => {
  const mounted = await openSession({
    onOpenUrl: (url) => void args.opened.push(url),
    configure: (client) => {
      client.setCommands(COMMANDS)
      client.setArtifacts([ARTIFACT])
      client.setArtifactData(args.data)
    },
  })

  await run(mounted, 'artifacts')
  await frameShowing({ setup: mounted.setup, text: 'Budget', within: WITHIN })
  mounted.setup.mockInput.pressEnter()
  await frameShowing({ setup: mounted.setup, text: 'settings', within: WITHIN })
  return mounted
}

describe('the artifacts panel', () => {
  test('opens a key, refuses invalid json and saves the edit', async () => {
    const opened: string[] = []
    const mounted = await openArtifacts({
      opened,
      data: { budget: { settings: { theme: 'dark' } } },
    })

    try {
      mounted.setup.mockInput.pressEnter()
      await frameShowing({ setup: mounted.setup, text: '"theme": "dark"', within: WITHIN })
      await frameSettled({ setup: mounted.setup })

      await mounted.setup.mockInput.typeText('x')
      mounted.setup.mockInput.pressEnter()
      await frameShowing({ setup: mounted.setup, text: 'not valid JSON', within: WITHIN })
      expect(mounted.client()?.calls.artifactDataSet).toHaveLength(0)

      mounted.setup.mockInput.pressBackspace()
      await mounted.setup.mockInput.typeText(' ')
      mounted.setup.mockInput.pressEnter()
      await frameWhen({
        setup: mounted.setup,
        holds: () => (mounted.client()?.calls.artifactDataSet.length ?? 0) === 1,
        within: WITHIN,
        describe: 'the value to save',
      })
      expect(mounted.client()?.calls.artifactDataSet[0]).toEqual({
        subdomain: 'budget',
        key: 'settings',
        value: { theme: 'dark' },
      })
    } finally {
      await teardown(mounted.setup)
    }
  }, 60_000)

  test('confirms before it deletes a key, then opens the artifact link', async () => {
    const opened: string[] = []
    const mounted = await openArtifacts({
      opened,
      data: { budget: { settings: { theme: 'dark' } } },
    })

    try {
      mounted.setup.mockInput.pressKey('d')
      await frameShowing({
        setup: mounted.setup,
        text: 'delete "settings" and its value?',
        within: WITHIN,
      })
      mounted.setup.mockInput.pressKey('y')
      await frameWhen({
        setup: mounted.setup,
        holds: () => (mounted.client()?.calls.artifactDataDelete.length ?? 0) === 1,
        within: WITHIN,
        describe: 'the delete to run',
      })
      expect(mounted.client()?.calls.artifactDataDelete[0]).toEqual({
        subdomain: 'budget',
        key: 'settings',
      })
      await frameShowing({
        setup: mounted.setup,
        text: 'this artifact has no data keys',
        within: WITHIN,
      })

      mounted.setup.mockInput.pressKey('o')
      await frameWhen({
        setup: mounted.setup,
        holds: () => opened.length === 1,
        within: WITHIN,
        describe: 'the artifact link to open',
      })
      expect(opened[0]).toBe('https://budget.byatlas.site')
    } finally {
      await teardown(mounted.setup)
    }
  }, 60_000)

  test('adds a key and stores its parsed value', async () => {
    const opened: string[] = []
    const mounted = await openArtifacts({
      opened,
      data: { budget: { settings: { theme: 'dark' } } },
    })

    try {
      mounted.setup.mockInput.pressKey('n')
      await frameShowing({
        setup: mounted.setup,
        text: 'the key to store the value under',
        within: WITHIN,
      })
      await frameSettled({ setup: mounted.setup })
      await mounted.setup.mockInput.typeText('greeting')
      mounted.setup.mockInput.pressEnter()
      await frameShowing({ setup: mounted.setup, text: 'Enter a JSON value.', within: WITHIN })
      await frameSettled({ setup: mounted.setup })

      await mounted.setup.mockInput.typeText('"hi"')
      mounted.setup.mockInput.pressEnter()
      await frameWhen({
        setup: mounted.setup,
        holds: () => (mounted.client()?.calls.artifactDataSet.length ?? 0) === 1,
        within: WITHIN,
        describe: 'the new value to save',
      })
      expect(mounted.client()?.calls.artifactDataSet[0]).toEqual({
        subdomain: 'budget',
        key: 'greeting',
        value: 'hi',
      })
    } finally {
      await teardown(mounted.setup)
    }
  }, 60_000)
})
