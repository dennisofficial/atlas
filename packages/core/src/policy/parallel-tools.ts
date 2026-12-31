import { PLAN_TOOL_NAME } from '../plan/plan'
import { TOOL_SEARCH_NAME } from '../tools/deferred'

const PARALLEL_TOOLS: ReadonlySet<string> = new Set([
  'read',
  'grep',
  'glob',
  'skill',
  'advisor',
  'web_search',
  'web_fetch',
  'shell_output',
  'shell_list',
  'agent_list',
  'worktree_list',
  'artifact_list',
  'list_sessions',
  'list_projects',
  'list_teammates',
  PLAN_TOOL_NAME,
  TOOL_SEARCH_NAME,
])

export const runsInParallel = (toolName: string): boolean => PARALLEL_TOOLS.has(toolName)
