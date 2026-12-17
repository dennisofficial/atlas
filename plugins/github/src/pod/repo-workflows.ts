import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import { noWorkflowError, workflowKeyOf } from '../core'
import { runGh } from './gh'

type GhCtx = Pick<PluginPodContext, 'call'>

const GITHUB_HOST = 'github.com'

const WORKFLOWS_SUFFIX = '/actions/workflows'

const WORKFLOW_JQ = '.workflows[] | {name: .name, path: .path}'

type RepoWorkflow = { name: string; path: string }

const workflowsArgv = (repo: string): readonly string[] => [
  'api',
  '--paginate',
  `repos/${repo.slice(GITHUB_HOST.length + 1)}${WORKFLOWS_SUFFIX}`,
  '-q',
  WORKFLOW_JQ,
]

const lineWorkflowOf = (line: string): RepoWorkflow | null => {
  let parsed: unknown
  try {
    parsed = JSON.parse(line)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null) return null
  const { name, path } = parsed as { name?: unknown; path?: unknown }
  return typeof name === 'string' && typeof path === 'string' ? { name, path } : null
}

const repoWorkflowsOf = (text: string): RepoWorkflow[] | null => {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
  const workflows: RepoWorkflow[] = []
  for (const line of lines) {
    const workflow = lineWorkflowOf(line)
    if (workflow === null) return null
    workflows.push(workflow)
  }
  return workflows
}

const readRepoWorkflows = async (args: {
  ctx: GhCtx
  cwd?: string | undefined
  repo: string
}): Promise<RepoWorkflow[] | null> => {
  const read = await runGh({ ctx: args.ctx, cwd: args.cwd, argv: workflowsArgv(args.repo) })
  return read.ok ? repoWorkflowsOf(read.text) : null
}

const workflowIsKnown = (args: {
  workflow: string
  workflows: readonly RepoWorkflow[]
}): boolean => {
  const wanted = workflowKeyOf(args.workflow)
  if (wanted === null) return true
  return args.workflows.some(
    (workflow) =>
      workflowKeyOf(workflow.name) === wanted || workflowKeyOf(workflow.path) === wanted,
  )
}

export const refuseUnknownWorkflow = async (args: {
  ctx: GhCtx
  cwd?: string | undefined
  repo: string
  workflow: string
}): Promise<{ error: string } | null> => {
  const workflows = await readRepoWorkflows(args)
  if (workflows === null) return null
  if (workflowIsKnown({ workflow: args.workflow, workflows })) return null
  return {
    error: noWorkflowError({
      repo: args.repo.slice(GITHUB_HOST.length + 1),
      workflow: args.workflow,
      names: workflows.map((workflow) => workflow.name),
    }),
  }
}
