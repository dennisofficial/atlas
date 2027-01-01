export type PublishCommit = {
  sha: string
  tree: string
  parents: readonly string[]
  message: string
}

export type PublishPlan =
  | {
      moved: false
      published: ReadonlyMap<string, string>
      pending: readonly PublishCommit[]
    }
  | { moved: true }

export const COMMIT_LOG_FORMAT = '%H%x00%T%x00%P%x00%B%x00'

const FIELDS = 4

export const parseCommitLog = (log: string): PublishCommit[] => {
  const fields = log.split('\0')
  const commits: PublishCommit[] = []
  for (let start = 0; start + FIELDS <= fields.length; start += FIELDS) {
    const [sha = '', tree = '', parents = '', message = ''] = fields.slice(start, start + FIELDS)
    commits.push({
      sha: sha.trim(),
      tree,
      parents: parents.split(' ').filter((parent) => parent !== ''),
      message: message.trimEnd(),
    })
  }
  return commits
}

const sameList = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((entry, index) => entry === right[index])

export const publishPlanOf = (args: {
  local: readonly PublishCommit[]
  remoteOnly: readonly PublishCommit[]
}): PublishPlan => {
  const unclaimed = new Map(args.remoteOnly.map((commit) => [commit.sha, commit]))
  const published = new Map<string, string>()
  const pending: PublishCommit[] = []
  for (const commit of args.local) {
    const parents = commit.parents.map((parent) => published.get(parent) ?? parent)
    const twin = [...unclaimed.values()].find(
      (remote) =>
        remote.tree === commit.tree &&
        remote.message === commit.message &&
        sameList(remote.parents, parents),
    )
    if (twin === undefined) {
      pending.push(commit)
      continue
    }
    unclaimed.delete(twin.sha)
    published.set(commit.sha, twin.sha)
  }
  if (unclaimed.size > 0) return { moved: true }
  return { moved: false, published, pending }
}
