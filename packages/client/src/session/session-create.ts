import type { SessionCreateInput, SessionMessageDraft } from '@dltech/atlas-protocol'

export const sessionCreateInputOf = (args: {
  projectId?: string | null | undefined
  model?: string | undefined
  effort?: string | undefined
  fast?: boolean | undefined
  firstMessage: SessionMessageDraft
}): SessionCreateInput => ({
  ...(args.projectId === null || args.projectId === undefined ? {} : { projectId: args.projectId }),
  ...(args.model === undefined ? {} : { model: args.model }),
  ...(args.effort === undefined ? {} : { effort: args.effort }),
  ...(args.fast === undefined ? {} : { fast: args.fast }),
  firstMessage: args.firstMessage,
})

export const NO_PROJECT_PRESELECTION = 'none'

export const initialProjectIdOf = (args: {
  projects: readonly { id: string }[]
  preselected: string | null | undefined
}): string | null => {
  if (args.preselected === NO_PROJECT_PRESELECTION) return null
  const preselected = args.projects.find((project) => project.id === args.preselected)
  return preselected?.id ?? args.projects[0]?.id ?? null
}
