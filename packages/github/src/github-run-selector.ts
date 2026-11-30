export const PULL_REQUEST_KIND = 'pull-request'
export const WORKFLOW_RUN_KIND = 'workflow-run'

const RUN_PREFIX = '#run:'
const WORKFLOW_PREFIX = '#workflow:'

export const runBranchOf = (args: { runId: number }): string => `${RUN_PREFIX}${args.runId}`

const PINNED_WORKFLOW = /^([^@]+)@(.+)@([0-9a-f]{40})@(\d+)$/

export const workflowBranchOf = (args: {
  workflow: string
  branch: string
  sha?: string
  committedAt?: Date
}): string => {
  const base = `${WORKFLOW_PREFIX}${args.workflow}@${args.branch}`
  return args.sha === undefined || args.committedAt === undefined
    ? base
    : `${base}@${args.sha}@${args.committedAt.getTime()}`
}

export type RunSelector =
  | { selector: 'run'; runId: number }
  | { selector: 'workflow'; workflow: string; branch: string; sha?: string; committedAt?: Date }

/** Reads back the discriminator a workflow-run link writes into `GithubSubscription.branch`. */
export function runSelectorOf(branch: string): RunSelector | null {
  if (branch.startsWith(RUN_PREFIX)) {
    const runId = Number(branch.slice(RUN_PREFIX.length))
    return Number.isInteger(runId) && runId > 0 ? { selector: 'run', runId } : null
  }
  if (!branch.startsWith(WORKFLOW_PREFIX)) return null
  const rest = branch.slice(WORKFLOW_PREFIX.length)
  const pinned = PINNED_WORKFLOW.exec(rest)
  if (
    pinned?.[1] !== undefined &&
    pinned[2] !== undefined &&
    pinned[3] !== undefined &&
    pinned[4] !== undefined
  ) {
    return {
      selector: 'workflow',
      workflow: pinned[1],
      branch: pinned[2],
      sha: pinned[3],
      committedAt: new Date(Number(pinned[4])),
    }
  }
  const at = rest.lastIndexOf('@')
  if (at <= 0 || at === rest.length - 1) return null
  return { selector: 'workflow', workflow: rest.slice(0, at), branch: rest.slice(at + 1) }
}
