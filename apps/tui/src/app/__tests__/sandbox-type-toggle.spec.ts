import { describe, expect, test } from 'bun:test'

import { EConfigLayer, encodeSettingValue, ESandboxType } from '@dltech/atlas-core'

import type { ProjectChoice } from '../../ui/project-prompt-model'
import type { GitRemote } from '../new-session'
import {
  NO_SANDBOX_TYPE_CHOICE,
  projectSandboxTypeOf,
  shownSandboxTypeOf,
  sentSandboxTypeOf,
  toggledChoiceOf,
} from '../sandbox-type-toggle'
import type { LayeredSettingsReply } from '../session-api'

const PROJECT: ProjectChoice = {
  id: 'project-1',
  name: 'b',
  repo: 'a/b',
  updatedAt: '2026-11-01T00:00:00.000Z',
}

const CWD = '/clone'

const gitOf = (originUrl: string | null): GitRemote => ({
  readOriginUrl: async () => originUrl,
  remoteDefaultBranch: async () => 'main',
})

const layersOf = (type: ESandboxType): LayeredSettingsReply['layers'] => [
  {
    layer: EConfigLayer.BuiltIn,
    owner: { id: null, name: 'Atlas' },
    values: [],
  },
  {
    layer: EConfigLayer.Project,
    owner: { id: PROJECT.id, name: PROJECT.name },
    values: [{ key: 'sandbox.type', value: encodeSettingValue(type), overriddenBy: null }],
  },
]

const apiOf = (args: {
  projects: readonly ProjectChoice[]
  type?: ESandboxType | null | undefined
}) => {
  const asked: string[] = []
  return {
    asked,
    api: {
      listProjects: async () => args.projects,
      createProject: async () => {
        throw new Error('the default never creates a project')
      },
      layeredSettings: async (projectId: string) => {
        asked.push(projectId)
        return args.type === null || args.type === undefined ? [] : layersOf(args.type)
      },
    },
  }
}

describe('the sandbox type choice', () => {
  test('nothing known shows the server fallback, and nothing is sent', () => {
    expect(shownSandboxTypeOf(NO_SANDBOX_TYPE_CHOICE)).toBe(ESandboxType.Vm)
    expect(sentSandboxTypeOf(NO_SANDBOX_TYPE_CHOICE)).toBeUndefined()
  })

  test('the project default shows, and is sent', () => {
    const choice = { chosen: null, project: ESandboxType.Performance }
    expect(shownSandboxTypeOf(choice)).toBe(ESandboxType.Performance)
    expect(sentSandboxTypeOf(choice)).toBe(ESandboxType.Performance)
  })

  test('a toggle beats the project default and keeps it for the next toggle', () => {
    const toggled = toggledChoiceOf({ chosen: null, project: ESandboxType.Performance })
    expect(toggled).toEqual({ chosen: ESandboxType.Vm, project: ESandboxType.Performance })
    expect(toggledChoiceOf(toggled)).toEqual({
      chosen: ESandboxType.Performance,
      project: ESandboxType.Performance,
    })
  })
})

describe('the project sandbox type', () => {
  test('reads the project that the clone belongs to', async () => {
    const { api, asked } = apiOf({ projects: [PROJECT], type: ESandboxType.Performance })

    const type = await projectSandboxTypeOf({
      api,
      cwd: CWD,
      git: gitOf('git@github.com:a/b.git'),
      isMounted: () => true,
    })

    expect(type).toBe(ESandboxType.Performance)
    expect(asked).toEqual([PROJECT.id])
  })

  test('asks no project for a clone no project claims', async () => {
    const { api, asked } = apiOf({ projects: [], type: ESandboxType.Performance })

    const type = await projectSandboxTypeOf({
      api,
      cwd: CWD,
      git: gitOf('git@github.com:no/such.git'),
      isMounted: () => true,
    })

    expect(type).toBeNull()
    expect(asked).toEqual([])
  })

  test('reads nothing once the screen is gone', async () => {
    const { api } = apiOf({ projects: [PROJECT], type: ESandboxType.Performance })

    const type = await projectSandboxTypeOf({
      api,
      cwd: CWD,
      git: gitOf('git@github.com:a/b.git'),
      isMounted: () => false,
    })

    expect(type).toBeNull()
  })
})
