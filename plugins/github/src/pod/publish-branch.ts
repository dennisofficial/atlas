import { githubRepoOfRemoteUrl } from '@dltech/atlas-core'
import type { PluginPodContext, PodBot, PodBotAccess } from '@dltech/atlas-plugin-sdk'

import { publishPlanOf } from '../core'
import { runGit } from './gh'
import { adoptPublished, branchStateOf, workflowFilesIn } from './publish-local'
import { movedReason, refusal, workflowReason, type PublishRefusal } from './publish-refusal'
import { publishToRemote, removeLeftoverRefs } from './publish-remote'
import { publishShellOf } from './publish-shell'

export type Published = {
  ok: true
  repo: string
  branch: string
  head: string
  commits: number
  text: string
}

type PublishArgs = {
  ctx: Pick<PluginPodContext, 'call'>
  bot: PodBot
  cwd: string
  signal: AbortSignal
  attempt: string
}

const BRANCH_PREFIX = 'refs/heads/'

const checkoutOf = async (
  args: PublishArgs,
): Promise<{ ok: true; repo: string; branch: string } | PublishRefusal> => {
  const { ctx, cwd, signal } = args
  const url = await runGit({
    ctx,
    cwd,
    signal,
    argv: ['config', '--get', 'remote.origin.url'],
  })
  if (!url.ok) {
    return refusal(
      `publish_branch needs a git checkout with an origin remote, and ${cwd} has none: ${url.reason}`,
    )
  }
  const repo = githubRepoOfRemoteUrl(url.text)
  if (repo === null) {
    return refusal(`The origin remote of ${cwd} is not a GitHub repository.`)
  }
  const ref = await runGit({ ctx, cwd, signal, argv: ['symbolic-ref', '--quiet', 'HEAD'] })
  if (!ref.ok || !ref.text.startsWith(BRANCH_PREFIX)) {
    return refusal(
      'HEAD is detached, so there is no branch to publish. Create one with `git switch -c <name>`, then call publish_branch again.',
    )
  }
  return { ok: true, repo, branch: ref.text.slice(BRANCH_PREFIX.length) }
}

const accessOf = async (args: { bot: PodBot; repo: string }): Promise<PodBotAccess> => {
  try {
    return await args.bot.access({ repo: args.repo })
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error)
    return refusal(
      `The Atlas bot token for ${args.repo} could not be read: ${cause}. Call publish_branch again.`,
    )
  }
}

const textOf = (args: {
  repo: string
  branch: string
  head: string
  commits: number
  created: boolean
  moved: boolean
  adopted: boolean
}): string => {
  const at = `${args.repo}@${args.branch}`
  const short = args.head.slice(0, 7)
  if (args.commits > 0) {
    const noun = args.commits === 1 ? 'commit' : 'commits'
    return `Published ${args.commits} ${noun} to ${at} as the Atlas bot, all Verified. The local branch now points at the published commits (head ${short}): the files are the same and the SHAs are new. Use \`gh\` to open or update the pull request.`
  }
  if (args.created) return `Created ${at} at ${short}. It has no commits of its own.`
  if (args.adopted) {
    return `${at} already has these commits. The local branch now points at the published copies (head ${short}).`
  }
  if (args.moved) return `Moved ${at} to ${short}. GitHub already had those commits.`
  return `Nothing to publish: ${at} already has HEAD (${short}).`
}

export const publishBranch = async (args: PublishArgs): Promise<Published | PublishRefusal> => {
  const checkout = await checkoutOf(args)
  if (!checkout.ok) return checkout
  const { repo, branch } = checkout
  const access = await accessOf({ bot: args.bot, repo })
  if (!access.ok) return refusal(access.reason)
  const { ctx, cwd, signal } = args
  const shell = publishShellOf({ ctx, cwd, signal, token: access.token })

  const state = await branchStateOf({ shell, branch })
  if (!state.ok) return state
  await removeLeftoverRefs(shell)
  const plan = publishPlanOf({ local: state.local, remoteOnly: state.remoteOnly })
  if (plan.moved) return refusal(movedReason({ repo, branch }))

  if (plan.pending.length > 0 && access.permissions['workflows'] !== 'write') {
    const workflows = await workflowFilesIn({ shell, commits: plan.pending })
    if (!workflows.ok) return workflows
    if (workflows.files.length > 0) {
      return refusal(workflowReason({ repo, files: workflows.files }))
    }
  }

  const { head, remoteHead } = state
  const remote = await publishToRemote({
    shell,
    repo,
    branch,
    head,
    remoteHead,
    pending: plan.pending,
    published: plan.published,
    attempt: args.attempt,
  })
  if (!remote.ok) return remote
  const adopted = await adoptPublished({ shell, repo, branch, head, target: remote.head })
  if (!adopted.ok) return adopted
  const commits = plan.pending.length
  return {
    ok: true,
    repo,
    branch,
    head: remote.head,
    commits,
    text: textOf({
      repo,
      branch,
      head: remote.head,
      commits,
      created: remoteHead === null,
      moved: remoteHead !== remote.head,
      adopted: remote.head !== head,
    }),
  }
}
