export type PublishRefusal = { ok: false; reason: string }

const WORKFLOW_DENIED = /refusing to allow[^\n]*workflow|workflows?[^\n]{0,40}permission/i
const NOT_FORWARD = /fast.forward|already exists|fetch first/i
const FORBIDDEN = /resource not accessible|HTTP 403|permission to [^\n]* denied/i

export const refusal = (reason: string): PublishRefusal => ({ ok: false, reason })

export const movedReason = (args: { repo: string; branch: string }): string =>
  `origin/${args.branch} on ${args.repo} has commits that HEAD does not have: someone else pushed, or HEAD was rebased or amended after publishing. The branch was left as it is, so nothing was overwritten. Run \`git fetch origin\` and \`git merge origin/${args.branch}\` (do not rebase), then call publish_branch again.`

export const workflowReason = (args: { repo: string; files: readonly string[] }): string => {
  const named = args.files.length === 0 ? '' : ` (${args.files.join(', ')})`
  return `The Atlas bot cannot publish to ${args.repo}: these commits change GitHub workflow files${named}, and the Atlas GitHub App lacks the workflows: write permission. Nothing was published. Add that permission to the App, or take the workflow change out of these commits.`
}

const explanationOf = (args: { repo: string; branch: string; output: string }): string | null => {
  if (WORKFLOW_DENIED.test(args.output)) return workflowReason({ repo: args.repo, files: [] })
  if (NOT_FORWARD.test(args.output)) return movedReason(args)
  if (FORBIDDEN.test(args.output)) {
    return `The Atlas bot may not write to ${args.repo}. Check that the Atlas GitHub App has the contents: write permission there and that no ruleset excludes it.`
  }
  return null
}

export const githubRefusal = (args: {
  repo: string
  branch: string
  step: string
  output: string
}): PublishRefusal => {
  const explanation =
    explanationOf(args) ?? `publish_branch could not ${args.step} on ${args.repo}.`
  return refusal(`${explanation}\nGitHub answered: ${args.output}`)
}
