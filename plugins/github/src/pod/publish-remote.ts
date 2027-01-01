import { createHash } from 'node:crypto'

import type { PublishCommit } from '../core'
import { githubRefusal, refusal, type PublishRefusal } from './publish-refusal'
import type { PublishShell } from './publish-shell'

type Target = { shell: PublishShell; repo: string; branch: string }

type Commits = {
  head: string
  pending: readonly PublishCommit[]
  published: ReadonlyMap<string, string>
}

export type PublishedHead = { ok: true; head: string }

const TEMPORARY_REFS = 'refs/atlas-bot'
const TEMPORARY_LINE = /^[0-9a-f]{40,64}\s+(refs\/atlas-bot\/(\d+)-[0-9a-f]+)$/
const ABANDONED_AFTER_SECONDS = 60 * 60
const COMMIT_ANSWER = /^([0-9a-f]{40,64}) (true|false)$/m
const COMMIT_ANSWER_QUERY = '.sha + " " + (.verification.verified|tostring)'

const encodedBranch = (branch: string): string =>
  branch.split('/').map(encodeURIComponent).join('/')

const temporaryRef = (args: { madeAt: string; attempt: string }): string => {
  const own = createHash('sha256').update(args.attempt).digest('hex').slice(0, 16)
  return `${TEMPORARY_REFS}/${args.madeAt}-${own}`
}

export const removeLeftoverRefs = async (shell: PublishShell): Promise<void> => {
  const listed = await shell.git(['ls-remote', 'origin', `${TEMPORARY_REFS}/*`])
  if (!listed.ok) return
  const now = Date.now() / 1000
  const abandoned = listed.text.split('\n').flatMap((line) => {
    const [, ref, madeAt] = TEMPORARY_LINE.exec(line) ?? []
    if (ref === undefined || now - Number(madeAt) <= ABANDONED_AFTER_SECONDS) return []
    return [ref]
  })
  if (abandoned.length === 0) return
  await shell.git(['push', '--quiet', 'origin', ...abandoned.map((ref) => `:${ref}`)])
}

const createCommits = async (args: Target & Commits): Promise<PublishedHead | PublishRefusal> => {
  const { shell, repo, branch } = args
  const published = new Map(args.published)
  for (const commit of args.pending) {
    const parents = commit.parents.map((parent) => published.get(parent) ?? parent)
    const made = await shell.gh([
      'api',
      '-X',
      'POST',
      `repos/${repo}/git/commits`,
      '-f',
      `message=${commit.message}`,
      '-f',
      `tree=${commit.tree}`,
      ...parents.flatMap((parent) => ['-f', `parents[]=${parent}`]),
      '--jq',
      COMMIT_ANSWER_QUERY,
    ])
    const answer = made.ok ? COMMIT_ANSWER.exec(made.text) : null
    if (answer === null) {
      const output = made.ok ? made.text : made.reason
      return githubRefusal({ repo, branch, step: 'create a commit', output })
    }
    const [, sha = '', verified] = answer
    if (verified !== 'true') {
      return refusal(
        `GitHub created ${sha} on ${repo} without marking it Verified, so the branch was not moved. Commits from the Atlas bot must be Verified.`,
      )
    }
    published.set(commit.sha, sha)
  }
  return { ok: true, head: published.get(args.head) ?? args.head }
}

const moveRef = async (
  args: Target & { from: string | null; to: string },
): Promise<PublishedHead | PublishRefusal> => {
  const { shell, repo, branch, from, to } = args
  if (from === to) return { ok: true, head: to }
  const moved = await shell.gh(
    from === null
      ? [
          'api',
          '-X',
          'POST',
          `repos/${repo}/git/refs`,
          '-f',
          `ref=refs/heads/${branch}`,
          '-f',
          `sha=${to}`,
        ]
      : [
          'api',
          '-X',
          'PATCH',
          `repos/${repo}/git/refs/heads/${encodedBranch(branch)}`,
          '-f',
          `sha=${to}`,
          '-F',
          'force=false',
        ],
  )
  if (!moved.ok)
    return githubRefusal({ repo, branch, step: 'move the branch', output: moved.reason })
  return { ok: true, head: to }
}

export const publishToRemote = async (
  args: Target & Commits & { remoteHead: string | null; attempt: string },
): Promise<PublishedHead | PublishRefusal> => {
  const { shell, repo, branch, head, remoteHead, attempt } = args
  if (args.pending.length === 0) {
    const to = args.published.get(head) ?? head
    return await moveRef({ shell, repo, branch, from: remoteHead, to })
  }
  const clock = await shell.clock()
  if (!clock.ok) {
    return refusal(`The time in the checkout could not be read: ${clock.reason}`)
  }
  const temporary = temporaryRef({ madeAt: clock.text, attempt })
  const uploaded = await shell.git(['push', '--quiet', 'origin', `${head}:${temporary}`])
  if (!uploaded.ok) {
    return githubRefusal({ repo, branch, step: 'upload the commits', output: uploaded.reason })
  }
  try {
    const created = await createCommits(args)
    if (!created.ok) return created
    return await moveRef({ shell, repo, branch, from: remoteHead, to: created.head })
  } finally {
    await shell.git(['push', '--quiet', 'origin', `:${temporary}`])
  }
}
