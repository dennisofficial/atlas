import { COMMIT_LOG_FORMAT, parseCommitLog, type PublishCommit } from '../core'
import { refusal, type PublishRefusal } from './publish-refusal'
import type { PublishShell } from './publish-shell'

export type BranchState = {
  ok: true
  head: string
  remoteHead: string | null
  local: PublishCommit[]
  remoteOnly: PublishCommit[]
}

const SHA_LINE = /^[0-9a-f]{40,64}$/
const WORKFLOWS = '.github/workflows'

const commitsIn = async (
  shell: PublishShell,
  range: readonly string[],
): Promise<{ ok: true; commits: PublishCommit[] } | PublishRefusal> => {
  const listed = await shell.git(['rev-list', '--topo-order', '--reverse', ...range])
  if (!listed.ok) return refusal(`publish_branch could not list the commits: ${listed.reason}`)
  const shas = listed.text.split('\n').filter((line) => SHA_LINE.test(line))
  if (shas.length === 0) return { ok: true, commits: [] }
  const log = await shell.git([
    'log',
    '--no-show-signature',
    '--no-walk=unsorted',
    `--format=${COMMIT_LOG_FORMAT}`,
    ...shas,
  ])
  if (!log.ok) return refusal(`publish_branch could not read the commits: ${log.reason}`)
  return { ok: true, commits: parseCommitLog(log.text) }
}

const isShallow = async (
  shell: PublishShell,
): Promise<{ ok: true; shallow: boolean } | PublishRefusal> => {
  const asked = await shell.git(['rev-parse', '--is-shallow-repository'])
  if (!asked.ok) return refusal(`publish_branch could not read the checkout: ${asked.reason}`)
  return { ok: true, shallow: asked.text === 'true' }
}

const shallowRefusal = (why: string): PublishRefusal =>
  refusal(
    `This checkout is a shallow clone, and publish_branch needs the whole history so that no commit loses its parents. Fetching it did not work: ${why}. Run \`git fetch --unshallow origin\` or publish from a full clone.`,
  )

const fetchHistory = async (shell: PublishShell): Promise<{ ok: true } | PublishRefusal> => {
  const before = await isShallow(shell)
  if (!before.ok) return before
  const fetched = await shell.git([
    'fetch',
    '--prune',
    '--quiet',
    ...(before.shallow ? ['--unshallow'] : []),
    'origin',
    '+refs/heads/*:refs/remotes/origin/*',
  ])
  if (!before.shallow) {
    return fetched.ok
      ? { ok: true }
      : refusal(`publish_branch could not fetch origin: ${fetched.reason}`)
  }
  if (!fetched.ok) return shallowRefusal(fetched.reason)
  const after = await isShallow(shell)
  if (!after.ok) return after
  return after.shallow ? shallowRefusal('origin did not send all of it') : { ok: true }
}

export const branchStateOf = async (args: {
  shell: PublishShell
  branch: string
}): Promise<BranchState | PublishRefusal> => {
  const { shell, branch } = args
  const fetched = await fetchHistory(shell)
  if (!fetched.ok) return fetched
  const head = await shell.git(['rev-parse', '--verify', '--quiet', 'HEAD'])
  if (!head.ok) return refusal(`The branch ${branch} has no commit to publish.`)
  const tracked = `refs/remotes/origin/${branch}`
  const remote = await shell.git(['rev-parse', '--verify', '--quiet', tracked])
  const remoteHead = remote.ok ? remote.text : null
  const local = await commitsIn(shell, [head.text, '--not', '--remotes=origin'])
  if (!local.ok) return local
  const remoteOnly =
    remoteHead === null
      ? { ok: true as const, commits: [] }
      : await commitsIn(shell, [remoteHead, '--not', head.text])
  if (!remoteOnly.ok) return remoteOnly
  return {
    ok: true,
    head: head.text,
    remoteHead,
    local: local.commits,
    remoteOnly: remoteOnly.commits,
  }
}

export const workflowFilesIn = async (args: {
  shell: PublishShell
  commits: readonly PublishCommit[]
}): Promise<{ ok: true; files: string[] } | PublishRefusal> => {
  const listed = await args.shell.git([
    'log',
    '--no-show-signature',
    '--no-walk=unsorted',
    '--format=',
    '--name-only',
    '--no-renames',
    '--diff-merges=combined',
    ...args.commits.map((commit) => commit.sha),
    '--',
    `:(top)${WORKFLOWS}`,
  ])
  if (!listed.ok) return refusal(`publish_branch could not read the changes: ${listed.reason}`)
  const files = listed.text.split('\n').filter((line) => line.startsWith(`${WORKFLOWS}/`))
  return { ok: true, files: [...new Set(files)] }
}

export const adoptPublished = async (args: {
  shell: PublishShell
  repo: string
  branch: string
  head: string
  target: string
}): Promise<{ ok: true } | PublishRefusal> => {
  const { shell, repo, branch, head, target } = args
  const done = `The commits are published to ${repo}@${branch}`
  const fetched = await shell.git([
    'fetch',
    '--quiet',
    'origin',
    `+refs/heads/${branch}:refs/remotes/origin/${branch}`,
  ])
  if (!fetched.ok) {
    return refusal(
      `${done}, but fetching them back failed, so the local branch did not move. Call publish_branch again. git said: ${fetched.reason}`,
    )
  }
  if (target !== head) {
    const mine = await shell.git(['rev-parse', `${head}^{tree}`])
    const theirs = await shell.git(['rev-parse', `${target}^{tree}`])
    if (!mine.ok || !theirs.ok || mine.text !== theirs.text) {
      return refusal(
        `${done} at ${target}, but its files differ from HEAD, so the local branch did not move. Compare the two with \`git diff HEAD origin/${branch}\`.`,
      )
    }
    const moved = await shell.git([
      'update-ref',
      '-m',
      'publish_branch',
      `refs/heads/${branch}`,
      target,
      head,
    ])
    if (!moved.ok) {
      return refusal(
        `${done}, but the local branch changed while they were published, so it did not move. Call publish_branch again to publish the new commits. git said: ${moved.reason}`,
      )
    }
  }
  await shell.git(['branch', '--quiet', `--set-upstream-to=origin/${branch}`, branch])
  return { ok: true }
}
