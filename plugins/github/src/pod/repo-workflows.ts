import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import { noWorkflowError, workflowKeyOf } from '../core'
import { runGh } from './gh'

type GhCtx = Pick<PluginPodContext, 'call'>

const GITHUB_HOST = 'github.com'

const WORKFLOWS_SUFFIX = '/actions/workflows'

type RepoWorkflow = { name: string; path: string }

const workflowsArgv = (repo: string): readonly string[] => [
  'api',
  `repos/${repo.slice(GITHUB_HOST.length + 1)}${WORKFLOWS_SUFFIX}`,
]

const repoWorkflowsOf = (text: string): RepoWorkflow[] | null => {
  try {
    const { workflows } = JSON.parse(text) as { workflows?: unknown }
    if (!Array.isArray(workflows)) return null
    return workflows.flatMap((entry: unknown) => {
      if (typeof entry !== 'object' || entry === null) return []
      const { name, path } = entry as { name?: unknown; path?: unknown }
      return typeof name === 'string' && typeof path === 'string' ? [{ name, path }] : []
    })
  } catch {
    return null
  }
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
