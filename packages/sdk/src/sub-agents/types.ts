import type { ToolDefinition } from '@dltech/atlas-core'
import type { ToolSet } from 'ai'

import type { ToolApproval } from '../approvals'
import type { ModelSource } from '../types'

export type SubAgentsPluginOptions = {
  /** The model the child agent runs, or a function that answers one before every step. */
  model: ModelSource
  /** The tools the child can call. The child inherits none of the parent's tools. */
  tools?: ToolSet | readonly ToolDefinition[] | undefined
  /** The child's system prompt. It does not include the parent's prompt. */
  systemPrompt?: string | undefined
  /** The child's approval policy. The child inherits none of the parent's policy. */
  toolApproval?: ToolApproval | undefined
  /** Stop the child after this many model steps. */
  maxSteps?: number | undefined
  /** Stop the child after this many milliseconds. */
  timeoutMs?: number | undefined
}
