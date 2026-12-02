import { sandboxTypeOfLayers, toggledSandboxTypeOf } from '@dltech/atlas-client/settings'
import { DEFAULT_SANDBOX_TYPE, type ESandboxType } from '@dltech/atlas-core'

import { EProjectAnswer } from '../ui/project-prompt-model'
import { resolveProjectOf, type GitRemote } from './new-session'
import type { SessionApi } from './session-api'

export const SANDBOX_TYPE_CHORD = 'ctrl+e'

export type SandboxTypeApi = Pick<SessionApi, 'listProjects' | 'createProject' | 'layeredSettings'>

export type SandboxTypeChoice = {
  chosen: ESandboxType | null
  project: ESandboxType | null
}

export const NO_SANDBOX_TYPE_CHOICE: SandboxTypeChoice = { chosen: null, project: null }

export const shownSandboxTypeOf = (choice: SandboxTypeChoice): ESandboxType =>
  choice.chosen ?? choice.project ?? DEFAULT_SANDBOX_TYPE

export const sentSandboxTypeOf = (choice: SandboxTypeChoice): ESandboxType | undefined =>
  choice.chosen ?? choice.project ?? undefined

export const toggledChoiceOf = (choice: SandboxTypeChoice): SandboxTypeChoice => ({
  chosen: toggledSandboxTypeOf(shownSandboxTypeOf(choice)),
  project: choice.project,
})

const CANCELLED = async () => ({ kind: EProjectAnswer.Cancelled }) as const

export const projectSandboxTypeOf = async (args: {
  api: SandboxTypeApi
  cwd: string
  git: GitRemote
  isMounted: () => boolean
}): Promise<ESandboxType | null> => {
  const resolved = await resolveProjectOf({
    cwd: args.cwd,
    projects: args.api,
    git: args.git,
    ask: CANCELLED,
    isMounted: args.isMounted,
  })
  if (resolved === 'cancelled' || resolved.projectId === null || !args.isMounted()) return null
  return sandboxTypeOfLayers(await args.api.layeredSettings(resolved.projectId))
}
