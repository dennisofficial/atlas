import { GITHUB_REPO_PATTERN, MAX_ADDITIONAL_REPOS, type Project } from '@dltech/atlas-wire/web'

export type IProjectOverviewDraft = {
  name: string
  description: string
  baseBranch: string
  additionalRepositories: readonly string[]
}

export type IProjectIdentity = {
  owner: string
  name: string
  slug: string
  repo: string | null
}

export const identityOf = (project: Project): IProjectIdentity => {
  if (project.repo === null) {
    return { owner: '', name: project.name, slug: project.name, repo: null }
  }
  const [owner = '', repoName = ''] = project.repo.split('/')
  return { owner, name: repoName, slug: project.repo, repo: project.repo }
}

export const overviewDraftOf = (project: Project): IProjectOverviewDraft => ({
  name: project.name,
  description: project.description,
  baseBranch: project.baseBranch ?? '',
  additionalRepositories: project.additionalRepos.map((entry) => entry.repo),
})

export const additionalRepositoryProblem = ({ value }: { value: string }): string | null => {
  const trimmed = value.trim()
  if (trimmed === '') return null
  return GITHUB_REPO_PATTERN.test(trimmed) ? null : 'Use owner/name, or paste a github.com URL.'
}

export const canAddAdditionalRepository = ({
  repositories,
}: {
  repositories: readonly string[]
}): boolean => repositories.length < MAX_ADDITIONAL_REPOS

export const addAdditionalRepository = (repositories: readonly string[]): readonly string[] => [
  ...repositories,
  '',
]

export const removeAdditionalRepository = ({
  repositories,
  index,
}: {
  repositories: readonly string[]
  index: number
}): readonly string[] => repositories.filter((_, position) => position !== index)

export const editAdditionalRepository = ({
  repositories,
  index,
  value,
}: {
  repositories: readonly string[]
  index: number
  value: string
}): readonly string[] =>
  repositories.map((repository, position) => (position === index ? value : repository))

export const pickedAdditionalRepository = ({
  repositories,
  mainRepository,
  index,
  value,
}: {
  repositories: readonly string[]
  mainRepository: string | null
  index: number
  value: string
}): readonly string[] => {
  if (!Number.isInteger(index) || index < 0 || index > repositories.length) return repositories
  if (value.trim() === '' || additionalRepositoryProblem({ value }) !== null) return repositories
  const taken = [mainRepository, ...repositories.filter((_, position) => position !== index)]
  if (taken.some((name) => name?.toLowerCase() === value.toLowerCase())) return repositories
  if (index < repositories.length) return editAdditionalRepository({ repositories, index, value })
  return canAddAdditionalRepository({ repositories }) ? [...repositories, value] : repositories
}

export const overviewDraftsEqual = ({
  left,
  right,
}: {
  left: IProjectOverviewDraft
  right: IProjectOverviewDraft
}): boolean =>
  left.name === right.name &&
  left.description === right.description &&
  left.baseBranch === right.baseBranch &&
  left.additionalRepositories.join('\n') === right.additionalRepositories.join('\n')

export const overviewDraftIsValid = ({ draft }: { draft: IProjectOverviewDraft }): boolean =>
  draft.name.trim() !== '' &&
  draft.additionalRepositories.every(
    (repository) => additionalRepositoryProblem({ value: repository }) === null,
  )

export const overviewSaveBodyOf = ({
  project,
  draft,
}: {
  project: Project
  draft: IProjectOverviewDraft
}) => {
  const branchOf = new Map(project.additionalRepos.map((entry) => [entry.repo, entry.branch]))
  const repos = draft.additionalRepositories
    .map((repo) => repo.trim())
    .filter((repo) => repo !== '')
  return {
    name: draft.name.trim(),
    repo: project.repo,
    baseBranch: draft.baseBranch.trim() === '' ? null : draft.baseBranch.trim(),
    additionalRepos: repos.map((repo) => {
      const branch = branchOf.get(repo)
      return branch === undefined ? { repo } : { repo, branch }
    }),
    description: draft.description,
  }
}
