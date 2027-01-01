import type { HookRegistrations } from '@dltech/atlas-core'
import type { LogPort } from '@dltech/atlas-observability'

import type { AccessSource } from '../config/access-rows'
import { accessHook } from './access-hook'
import { githubRefusalHook } from './github-refusal-hook'
import type { ProjectFileOutcome } from './project-files'

export const sessionHooksOf = (args: {
  access: AccessSource | undefined
  userId: string
  projectId: string | null
  mounted: () => readonly ProjectFileOutcome[]
  bot: boolean
  refusal: () => string | undefined
  log?: LogPort | undefined
}): HookRegistrations | undefined => {
  if (args.access === undefined && !args.bot) return undefined
  const { userId, projectId, mounted, log } = args
  return {
    ...(args.access === undefined
      ? {}
      : { beforeTurn: [accessHook({ source: args.access, userId, projectId, mounted, log })] }),
    ...(args.bot ? { afterTool: [githubRefusalHook({ refusal: args.refusal })] } : {}),
  }
}
