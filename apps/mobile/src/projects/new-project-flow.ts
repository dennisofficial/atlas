import {
  findGithubRepo,
  type ProjectDraft,
  relativeTime,
  type SecretPair,
} from '@dltech/atlas-client/settings'
import type { GithubRepoSummary } from '@dltech/atlas-wire/web'
import type { Href } from 'expo-router'

export const NEW_PROJECT_ROUTE = '/new-project'

export const PROJECTS_ROUTE = '/projects'

export type NewProjectExit = { back: boolean; target: Href | null }

export const newProjectExitOf = ({
  canGoBack,
  target,
}: {
  canGoBack: boolean
  target: Href | null
}): NewProjectExit =>
  canGoBack ? { back: true, target } : { back: false, target: target ?? PROJECTS_ROUTE }

export const repositoryDetailOf = ({
  repos,
  repository,
  now,
}: {
  repos: readonly GithubRepoSummary[]
  repository: string
  now?: number
}): string => {
  const repo = findGithubRepo({ repos, fullName: repository })
  if (repo === undefined) return 'From pasted link'
  const pushed =
    repo.pushedAt === null
      ? 'not pushed yet'
      : `updated ${relativeTime({ from: repo.pushedAt, now })}`
  return repo.isPrivate
    ? `Private, ${pushed}`
    : `${pushed.charAt(0).toUpperCase()}${pushed.slice(1)}`
}

export const repositoryPickerRouteOf = (additionalIndex?: number): Href =>
  additionalIndex === undefined
    ? '/new-project/repository'
    : {
        pathname: '/new-project/repository',
        params: { mode: 'additional', index: String(additionalIndex) },
      }

export const BRANCH_PICKER_ROUTE = '/new-project/branch'

export const PASTE_ENV_ROUTE = '/new-project/paste-env'

export const secretEditorRouteOf = (index?: number): Href =>
  index === undefined
    ? '/new-project/secret'
    : { pathname: '/new-project/secret', params: { index: String(index) } }

export const indexParamOf = (raw: string | undefined): number | null => {
  if (raw === undefined || !/^\d+$/.test(raw)) return null
  return Number(raw)
}

export const withItemAt = <T>({
  items,
  index,
  item,
}: {
  items: readonly T[]
  index: number | null
  item: T
}): T[] =>
  index === null || index >= items.length
    ? [...items, item]
    : items.map((current, position) => (position === index ? item : current))

export const withoutItemAt = <T>({ items, index }: { items: readonly T[]; index: number }): T[] =>
  items.filter((_, position) => position !== index)

export const takenRepositoriesOf = ({
  draft,
  index,
}: {
  draft: Pick<ProjectDraft, 'repo' | 'additionalRepos'>
  index: number | null
}): string[] => {
  const others =
    index === null
      ? draft.additionalRepos
      : draft.additionalRepos.filter((_, position) => position !== index)
  return index === null || draft.repo === null ? [...others] : [draft.repo, ...others]
}

export const defaultBranchLabelOf = (defaultBranch: string | null): string =>
  defaultBranch === null ? 'Default branch' : `Default branch (${defaultBranch})`

export const branchValueOf = ({
  branch,
  defaultBranch,
}: {
  branch: string | null
  defaultBranch: string | null
}): string => {
  if (branch !== null) return branch
  return defaultBranch === null ? 'Default' : `${defaultBranch} (default)`
}

export const maskedValueOf = (value: string): string => '•'.repeat(Math.min(value.length, 8))

export const pasteEnvErrorOf = (invalid: readonly number[]): string | null =>
  invalid.length === 0
    ? null
    : `Fix lines ${invalid.join(', ')}: expected NAME=value. No values were added.`

export const unsavedValuesMessageOf = (remaining: readonly SecretPair[]): string =>
  `Project created. Unsaved values: ${remaining.map((pair) => pair.name).join(', ') || 'none'}.`
