import { composeJobPrompt, jobInstructionsOf, repositoryPoliciesOf } from '@dltech/atlas-core'

import type { ControlTx } from './port'
import type { RoutineRow } from './routine-rows'

export const factoryOffIn = async (params: {
  tx: ControlTx
  routine: RoutineRow
}): Promise<boolean> => {
  if (params.routine.jobKind === null) return false
  const project = await params.tx.readFactoryProject(params.routine.projectId)
  return project?.factory?.enabled !== true
}

export const runPromptIn = async (params: {
  tx: ControlTx
  routine: RoutineRow
}): Promise<string> => {
  const { tx, routine } = params
  const kind = routine.jobKind
  if (kind === null) return routine.prompt
  const project = await tx.readFactoryProject(routine.projectId)
  return composeJobPrompt({
    kind,
    name: routine.name,
    instructions: jobInstructionsOf({ kind, prompt: routine.prompt }),
    repositories: repositoryPoliciesOf({
      repos: project?.repos ?? [],
      settings: project?.factory ?? null,
    }),
    openWorkLimit: project?.backlogLimit ?? null,
  })
}
