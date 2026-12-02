import { sandboxTypeOfLayers } from '@dltech/atlas-client/settings'
import type { ESandboxType } from '@dltech/atlas-core'

import { EProjectAnswer } from '../ui/project-prompt-model'
import { resolveProjectOf, type GitRemote } from './new-session'
import type { SessionApi } from './session-api'

export const SANDBOX_TYPE_CHORD = 'ctrl+e'

export type SandboxTypeApi = Pick<SessionApi, 'listProjects' | 'createProject' | 'layeredSettings'>

export type SandboxTypeProject = { id: string; type: ESandboxType }

const CANCELLED = async () => ({ kind: EProjectAnswer.Cancelled }) as const

export const projectSandboxTypeOf = async (args: {
  api: SandboxTypeApi
  cwd: string
  git: GitRemote
  isMounted: () => boolean
}): Promise<SandboxTypeProject | null> => {
  const resolved = await resolveProjectOf({
    cwd: args.cwd,
    projects: args.api,
    git: args.git,
    ask: CANCELLED,
    isMounted: args.isMounted,
  })
  if (resolved === 'cancelled' || resolved.projectId === null || !args.isMounted()) return null
  const type = sandboxTypeOfLayers(await args.api.layeredSettings(resolved.projectId))
  return { id: resolved.projectId, type }
}
