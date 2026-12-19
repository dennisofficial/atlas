import { start } from 'workflow/api'

import type { AgentWorkflowOptions, AgentWorkflowResult } from './types'
import { agentWorkflow } from './workflow'

/**
 * Starts one run from a route handler. Build the agent inside `createAgent`, marked `'use step'`,
 * so the model and tools stay in Node.
 */
export const startAgentWorkflow = async (
  options: AgentWorkflowOptions,
): Promise<{ runId: string }> => {
  const run = await start<[AgentWorkflowOptions], AgentWorkflowResult>(agentWorkflow, [options])
  return { runId: run.runId }
}
