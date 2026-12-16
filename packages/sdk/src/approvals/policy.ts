import { isRecord } from '@dltech/atlas-core'
import type { ToolSet } from 'ai'

import type { CreateAgentOptions } from '../types'
import {
  EToolApproval,
  type ToolApproval,
  type ToolApprovalAnswer,
  type ToolApprovalRequest,
} from './types'

export type ApprovalDecision = {
  status: EToolApproval | undefined
  reason: string | undefined
}

const NOT_APPLICABLE: ApprovalDecision = { status: undefined, reason: undefined }

const isStatus = (value: unknown): value is EToolApproval =>
  value === EToolApproval.Approved ||
  value === EToolApproval.Denied ||
  value === EToolApproval.UserApproval

const decisionOf = (value: unknown): ApprovalDecision => {
  if (value === true) return { status: EToolApproval.UserApproval, reason: undefined }
  if (isStatus(value)) return { status: value, reason: undefined }
  if (!isRecord(value) || !isStatus(value['type'])) return NOT_APPLICABLE
  const reason = value['reason']
  return { status: value['type'], reason: typeof reason === 'string' ? reason : undefined }
}

const settledDecisionOf = async (value: unknown): Promise<ApprovalDecision> =>
  decisionOf(await value)

const reasonOfDecision = (decision: ApprovalDecision, fallback: string): string =>
  decision.reason ?? fallback

const policyDecisionOf = async (args: {
  toolApproval: ToolApproval | undefined
  request: ToolApprovalRequest
}): Promise<ApprovalDecision> => {
  const policy = args.toolApproval
  if (policy === undefined || typeof policy === 'boolean') return decisionOf(policy)
  if (typeof policy === 'function') return settledDecisionOf(policy(args.request))
  if (!isRecord(policy)) return decisionOf(policy)
  if (!Object.hasOwn(policy, args.request.name)) return NOT_APPLICABLE
  const entry = policy[args.request.name]
  if (typeof entry === 'function') return settledDecisionOf(entry(args.request))
  return decisionOf(entry)
}

const needsApprovalDecisionOf = async (args: {
  tools: CreateAgentOptions['tools']
  request: ToolApprovalRequest
}): Promise<ApprovalDecision> => {
  const tools = args.tools
  if (tools === undefined || Array.isArray(tools)) return NOT_APPLICABLE
  const entry = (tools as ToolSet)[args.request.name]
  const needsApproval = isRecord(entry) ? entry['needsApproval'] : undefined
  if (typeof needsApproval !== 'function') return decisionOf(needsApproval)
  const asked = await needsApproval(args.request.input, {
    toolCallId: args.request.callId,
    messages: [],
    context: undefined,
  })
  return decisionOf(asked as ToolApprovalAnswer)
}

export const approvalDecisionOf = async (args: {
  tools: CreateAgentOptions['tools']
  toolApproval: ToolApproval | undefined
  request: ToolApprovalRequest
}): Promise<ApprovalDecision> => {
  const policy = await policyDecisionOf(args)
  if (policy.status !== undefined) return policy
  return needsApprovalDecisionOf(args)
}

export const approvalDeniedReason = (args: { decision: ApprovalDecision; name: string }): string =>
  reasonOfDecision(args.decision, `approval denied for ${args.name}`)

export const approvalRequestedReason = (args: {
  decision: ApprovalDecision
  name: string
}): string => reasonOfDecision(args.decision, `approval required to run ${args.name}`)
