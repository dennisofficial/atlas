import type { ProjectWorkspace } from '@dltech/atlas-wire'
import { BadGatewayException, NotFoundException } from '@nestjs/common'
import {
  GithubRequestCoordinator,
  GithubUserReadFailed,
  isGithubBudgetParked,
  withGithubRequestBudget,
} from '@dltech/atlas-github'

type GithubReadTarget = {
  owner: string
  repo: string
  token: string
  baseBranch: string | null
}

export async function withProjectGithubRead<T>({
  store,
  loadWorkspace,
  read,
  empty,
  failureMessage,
}: {
  store: GithubRequestCoordinator
  loadWorkspace: () => Promise<ProjectWorkspace>
  read: (target: GithubReadTarget) => Promise<T>
  empty: T
  failureMessage: string
}): Promise<T> {
  const workspace = await loadWorkspace()
  const [owner, repo] = workspace.repo?.split('/') ?? []
  const token = workspace.githubToken
  if (owner === undefined || repo === undefined || token === null) return empty
  try {
    return await withGithubRequestBudget({
      store,
      run: () => read({ owner, repo, token, baseBranch: workspace.baseBranch ?? null }),
    })
  } catch (failure) {
    if (isGithubBudgetParked(failure)) throw failure
    if (failure instanceof GithubUserReadFailed && failure.status === 404) {
      throw new NotFoundException('repository not found')
    }
    throw new BadGatewayException(failureMessage)
  }
}
