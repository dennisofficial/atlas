const GITHUB_PREFIX = 'github.com/'

export const normalizedPrRepo = (repo: string): string =>
  repo.replace(/^github\.com\//i, '').toLowerCase()

export const repoFullNameOf = (repo: string): string =>
  repo.startsWith(GITHUB_PREFIX) ? repo.slice(GITHUB_PREFIX.length) : repo
