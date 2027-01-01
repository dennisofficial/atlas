export const GITHUB_RUN_PROVIDER = 'github.workflow-run'

const GITHUB_HOST = 'github.com'

const RUN_NUMBER = /^#?(\d+)$/

const RUN_SHORTHAND = /^([\w.-]+)\/([\w.-]+)#(\d+)$/

const RUN_URL = /^https?:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/actions\/runs\/(\d+)(?:[/?#].*)?$/

const NAME_WITH_OWNER = /^[\w.-]+\/[\w.-]+$/

const WORKFLOW_PATH = /^[\w./-]+$/

const COMMIT_SHA = /^[0-9a-f]{40}$/

const PINNED_SELECTOR = /^#workflow:([^@]+)@(.+)@([0-9a-f]{40})@(\d+)$/

const LEGACY_SELECTOR = /^#workflow:(.+)@([^@]+)$/

const SHORT_SHA_LENGTH = 7

export const BAD_RUN_ID_ERROR = 'A workflow run id starts at 1'

export const NO_RUN_ERROR =
  'No workflow run exists for this project directory yet. Pass #<run id>, a run URL, or <workflow>@<branch>'

export const NO_RUN_REPOSITORY_ERROR =
  'No GitHub repository to take a run from; pass owner/repo#<run id> or a run URL'

export const NO_RUN_FOR_PUSH_ERROR =
  'No workflow run exists for this push yet. Subscribe with <workflow>@<branch> to wait for the first run that covers the branch tip'

export const unlistedRunsError = (reason: string): string =>
  `The workflow runs could not be listed: ${reason}. Pass #<run id>, a run URL, or <workflow>@<branch>`

export const noCommitError = (args: { repo: string; branch: string }): string =>
  `No commit found on ${args.branch} in ${args.repo}. Push it first, or pass #<run id>`

export const UNRECOGNIZED_RUN_ERROR =
  'Not a workflow run reference; pass nothing, #<run id>, owner/repo#<run id>, a github.com run URL, or [owner/repo#]<workflow>@<branch>'

export const GITHUB_EVENT_RUN_ERROR =
  'A workflow selector needs the project directory to name its repository. Pass owner/repo#<run id>, a run URL, or owner/repo#<workflow>@<branch>'

export type RunTarget =
  | { kind: 'run'; repo: string; runId: number }
  | {
      kind: 'selector'
      repo: string
      workflow: string
      branch: string
      sha?: string
      committedAt?: string
    }

export type RunTargetInput =
  | { kind: 'current' }
  | { kind: 'run'; repo?: string | undefined; runId: number }
  | { kind: 'selector'; repo?: string | undefined; workflow: string; branch?: string | undefined }
  | { kind: 'error'; error: string }

const githubRepo = (owner: string, repo: string): string =>
  `${GITHUB_HOST}/${owner}/${repo}`.toLowerCase()

export const workflowNameOf = (raw: string): string => {
  const name = raw.trim().toLowerCase()
  const last = name.split('/').pop() ?? name
  return last.includes('.') ? name : `${name}.yml`
}

const WORKFLOW_FILE = /\.ya?ml$/i

const REPO_QUALIFIER = /^([A-Za-z0-9][\w.-]*)\/([A-Za-z0-9][\w.-]*)(#|\s+|\/)(\S.*)$/

const RUN_ID_ONLY = /^[\d#]+$/

type QualifiedWorkflow = { repo: string; workflow: string }

const qualifiedWorkflowOf = (raw: string): QualifiedWorkflow | undefined => {
  const matched = REPO_QUALIFIER.exec(raw.trim())
  if (matched === null) return undefined
  const [, owner, repo, separator, rest] = matched
  if (owner === undefined || repo === undefined) return undefined
  if (separator === undefined || rest === undefined) return undefined
  if (separator === '#' && RUN_ID_ONLY.test(rest)) return undefined
  if (separator === '/' && !WORKFLOW_FILE.test(rest)) return undefined
  return { repo: githubRepo(owner, repo), workflow: rest.trim() }
}

const selectorOf = (args: { raw: string; branch?: string | undefined }): RunTargetInput => {
  const qualified = qualifiedWorkflowOf(args.raw)
  const workflow = workflowNameOf(qualified?.workflow ?? args.raw)
  return {
    kind: 'selector',
    ...(qualified === undefined ? {} : { repo: qualified.repo }),
    workflow,
    ...(args.branch === undefined ? {} : { branch: args.branch }),
  }
}

const noWorkflowNamesText = (names: readonly string[]): string =>
  names.length === 0 ? 'it has no workflows' : `its workflows are ${names.join(', ')}`

export const noWorkflowError = (args: {
  repo: string
  workflow: string
  names: readonly string[]
}): string =>
  `${args.repo} has no workflow matching ${args.workflow}; ${noWorkflowNamesText(args.names)}`

export const workflowKeyOf = (raw: string | null | undefined): string | null => {
  if (raw === undefined || raw === null) return null
  const base = (raw.split('/').pop() ?? raw).trim().toLowerCase().replace(WORKFLOW_FILE, '')
  return base.length === 0 ? null : base
}

export const parseRunTargetInput = (raw: string): RunTargetInput => {
  const input = raw.trim()
  if (input.length === 0) return { kind: 'current' }

  const bare = RUN_NUMBER.exec(input)
  if (bare?.[1] !== undefined) {
    const runId = Number(bare[1])
    return runId < 1 ? { kind: 'error', error: BAD_RUN_ID_ERROR } : { kind: 'run', runId }
  }

  const [, owner, repo, runId] = RUN_SHORTHAND.exec(input) ?? RUN_URL.exec(input) ?? []
  if (owner !== undefined && repo !== undefined && runId !== undefined) {
    const id = Number(runId)
    return id < 1
      ? { kind: 'error', error: BAD_RUN_ID_ERROR }
      : { kind: 'run', repo: githubRepo(owner, repo), runId: id }
  }

  const at = input.lastIndexOf('@')
  if (at > 0) {
    const branch = input.slice(at + 1).trim()
    if (branch.length === 0) return { kind: 'error', error: UNRECOGNIZED_RUN_ERROR }
    return selectorOf({ raw: input.slice(0, at), branch })
  }

  const qualified = qualifiedWorkflowOf(input)
  if (qualified !== undefined) return selectorOf({ raw: input })

  if (!NAME_WITH_OWNER.test(input) && WORKFLOW_PATH.test(input) && input.includes('.'))
    return selectorOf({ raw: input })

  return { kind: 'error', error: UNRECOGNIZED_RUN_ERROR }
}

export const runTargetOf = (value: unknown): RunTarget | null => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const { kind, repo, runId, workflow, branch, sha, committedAt } = value as Record<string, unknown>
  if (typeof repo !== 'string' || !repo.toLowerCase().startsWith(`${GITHUB_HOST}/`)) return null
  const lowered = repo.toLowerCase()

  if (kind === 'run') {
    if (typeof runId !== 'number' || !Number.isInteger(runId) || runId < 1) return null
    return { kind: 'run', repo: lowered, runId }
  }
  if (kind !== 'selector') return null
  if (typeof workflow !== 'string' || workflow.length === 0) return null
  if (typeof branch !== 'string') return null
  if (sha === undefined && committedAt === undefined) {
    return { kind: 'selector', repo: lowered, workflow, branch }
  }
  if (typeof sha !== 'string' || !COMMIT_SHA.test(sha)) return null
  if (typeof committedAt !== 'string' || Number.isNaN(Date.parse(committedAt))) return null

  return { kind: 'selector', repo: lowered, workflow, branch, sha, committedAt }
}

const commitTagOf = (target: RunTarget): string =>
  target.kind === 'selector' && target.sha !== undefined
    ? ` ${target.sha.slice(0, SHORT_SHA_LENGTH)}`
    : ''

export const runSelectorTitleOf = (target: Extract<RunTarget, { kind: 'selector' }>): string =>
  `${target.workflow}@${target.branch}${commitTagOf(target)}`

export const runLabelOf = (target: RunTarget): string => {
  const repo = target.repo.slice(GITHUB_HOST.length + 1)
  return target.kind === 'run' ? `${repo}#${target.runId}` : `${repo} ${runSelectorTitleOf(target)}`
}

const selectorKeyOf = (target: Extract<RunTarget, { kind: 'selector' }>): string => {
  const base = `#workflow:${target.workflow}@${target.branch}`
  if (target.sha === undefined || target.committedAt === undefined) return base
  return `${base}@${target.sha}@${Date.parse(target.committedAt)}`
}

export const runTargetKey = (target: RunTarget): string =>
  target.kind === 'run'
    ? `${target.repo}#run:${target.runId}`
    : `${target.repo}${selectorKeyOf(target)}`

export const runSelectorOf = (target: RunTarget): string =>
  runTargetKey(target).slice(target.repo.length)

export const runTargetOfSelector = (args: { repo: string; selector: string }): RunTarget | null => {
  const run = /^#run:(\d+)$/.exec(args.selector)
  if (run?.[1] !== undefined) {
    return runTargetOf({ kind: 'run', repo: args.repo, runId: Number(run[1]) })
  }

  const pinned = PINNED_SELECTOR.exec(args.selector)
  if (
    pinned?.[1] !== undefined &&
    pinned[2] !== undefined &&
    pinned[3] !== undefined &&
    pinned[4] !== undefined
  ) {
    return runTargetOf({
      kind: 'selector',
      repo: args.repo,
      workflow: pinned[1],
      branch: pinned[2],
      sha: pinned[3],
      committedAt: new Date(Number(pinned[4])).toISOString(),
    })
  }

  const selector = LEGACY_SELECTOR.exec(args.selector)
  if (selector?.[1] === undefined || selector[2] === undefined) return null

  return runTargetOf({
    kind: 'selector',
    repo: args.repo,
    workflow: selector[1],
    branch: selector[2],
  })
}

export const sameRunTarget = (a: RunTarget, b: RunTarget): boolean =>
  runTargetKey(a) === runTargetKey(b)
