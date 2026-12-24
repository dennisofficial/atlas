export function parseHookRepoParam(args: { repo: string }): string | null {
  const parts = decodeURIComponent(args.repo).split('/')
  if (parts.length !== 2) return null
  const [owner, repo] = parts
  if (owner === undefined || repo === undefined || owner.length === 0 || repo.length === 0) {
    return null
  }
  return `${owner}/${repo}`
}
