import { MAX_PROJECT_NAME_LENGTH, type Project, type ProjectSave } from '@dltech/atlas-wire/web'

import { ERepoInputKind, parseRepoInput } from '../github/repositories'
import { projectSecretsErrorOf } from './new-project-secrets'
import type { ProjectSubmission } from './new-project-submit'
import { ENewProjectStep, EProjectSource, type ProjectDraft } from './new-project-types'

export enum EProjectNameError {
  Empty = 'Empty',
  TooLong = 'TooLong',
  Duplicate = 'Duplicate',
}

export const PROJECT_NAME_ERROR_MESSAGES: Record<EProjectNameError, string> = {
  [EProjectNameError.Empty]: 'Give the project a name.',
  [EProjectNameError.TooLong]: `Keep the name to ${MAX_PROJECT_NAME_LENGTH} characters or fewer.`,
  [EProjectNameError.Duplicate]: 'You already have a project with that name.',
}

export function emptyProjectDraft(): ProjectDraft {
  return {
    source: EProjectSource.Existing,
    repo: null,
    repoQuery: '',
    branch: null,
    name: '',
    nameTouched: false,
    description: '',
    additionalRepos: [],
    secrets: [],
  }
}

export function draftRepoOf(draft: ProjectDraft): string | null {
  return draft.source === EProjectSource.Existing ? draft.repo : null
}

export const suggestedProjectNameOf = (draft: ProjectDraft): string =>
  draftRepoOf(draft)?.split('/')[1] ?? ''

export const projectNameOf = (draft: ProjectDraft): string =>
  draft.nameTouched ? draft.name : suggestedProjectNameOf(draft) || draft.name

export const draftRepositoryPatchOf = (repo: string): Partial<ProjectDraft> => ({
  repo,
  repoQuery: repo,
  branch: null,
})

export function projectNameErrorOf({
  name,
  projects,
}: {
  name: string
  projects: readonly Pick<Project, 'name'>[]
}): EProjectNameError | null {
  const trimmed = name.trim()
  if (!trimmed) return EProjectNameError.Empty
  if (trimmed.length > MAX_PROJECT_NAME_LENGTH) return EProjectNameError.TooLong
  const taken = projects.some((project) => project.name.toLowerCase() === trimmed.toLowerCase())
  return taken ? EProjectNameError.Duplicate : null
}

export function visibleProjectNameError({
  error,
  touched,
}: {
  error: EProjectNameError | null
  touched: boolean
}): EProjectNameError | null {
  if (error === EProjectNameError.Empty && !touched) return null
  return error
}

export const BAD_ADDITIONAL_REPOS_MESSAGE =
  'Each additional repository must be a GitHub URL or owner/name, and not repeat another.'

export function draftAdditionalReposOf(draft: ProjectDraft): string[] | null {
  if (draftRepoOf(draft) === null) return []
  const seen = new Set([draftRepoOf(draft)?.split('/')[1]?.toLowerCase()])
  const repos: string[] = []
  for (const entry of draft.additionalRepos) {
    const parsed = parseRepoInput(entry)
    if (parsed.kind === ERepoInputKind.Empty) continue
    if (parsed.kind === ERepoInputKind.Invalid) return null
    const name = parsed.repo.split('/')[1]?.toLowerCase()
    if (seen.has(name)) return null
    seen.add(name)
    repos.push(parsed.repo)
  }
  return repos
}

export const canContinueFromRepository = (draft: ProjectDraft): boolean => draft.repo !== null

export function canCreateProject({
  draft,
  projects,
  submission,
  submitting,
}: {
  draft: ProjectDraft
  projects: readonly Pick<Project, 'name'>[]
  submission: Pick<ProjectSubmission, 'projectId'>
  submitting: boolean
}): boolean {
  if (submitting) return false
  if (submission.projectId !== null) return true
  if (draft.source === EProjectSource.Existing && draft.repo === null) return false
  return (
    projectNameErrorOf({ name: projectNameOf(draft), projects }) === null &&
    draftAdditionalReposOf(draft) !== null &&
    projectSecretsErrorOf(draft.secrets) === null
  )
}

export function nextProjectStep({
  step,
  source,
}: {
  step: ENewProjectStep
  source: EProjectSource
}): ENewProjectStep {
  if (step === ENewProjectStep.Source) {
    return source === EProjectSource.NoRepo ? ENewProjectStep.Details : ENewProjectStep.Repository
  }
  return ENewProjectStep.Details
}

export function previousProjectStep({
  step,
  source,
}: {
  step: ENewProjectStep
  source: EProjectSource
}): ENewProjectStep {
  if (step === ENewProjectStep.Details && source !== EProjectSource.NoRepo) {
    return ENewProjectStep.Repository
  }
  return ENewProjectStep.Source
}

export function projectStepPosition({
  step,
  source,
}: {
  step: ENewProjectStep
  source: EProjectSource
}): { current: number; total: number } {
  const total = source === EProjectSource.NoRepo ? 2 : 3
  if (step === ENewProjectStep.Source) return { current: 1, total }
  if (step === ENewProjectStep.Repository) return { current: 2, total }
  return { current: total, total }
}

export function projectSaveBodyOf({
  draft,
  name,
}: {
  draft: ProjectDraft
  name: string
}): ProjectSave {
  const repo = draftRepoOf(draft)
  return {
    name: name.trim(),
    repo,
    baseBranch: repo === null ? null : draft.branch,
    additionalRepos: (draftAdditionalReposOf(draft) ?? []).map((entry) => ({ repo: entry })),
    description: draft.description.trim(),
  }
}
