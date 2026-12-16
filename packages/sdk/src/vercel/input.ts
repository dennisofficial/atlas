import type { ModelMessage } from 'ai'

import { SdkUnsupportedError } from '../errors'

export type ApprovalResponse = { callId: string; approved: boolean }

export type ApprovalResponses = readonly [ApprovalResponse, ...ApprovalResponse[]]

export type VercelCallInput =
  | { kind: 'text'; text: string }
  | { kind: 'approval'; answers: ApprovalResponses }

type ApprovalPart = { approvalId: string; approved: boolean }

type Scanned = {
  texts: string[]
  approvals: ApprovalPart[]
  unsupported: string | undefined
}

const typeOfPart = (part: unknown): string => {
  if (typeof part !== 'object' || part === null || !('type' in part)) return 'unknown'
  const type = (part as { type: unknown }).type
  return typeof type === 'string' ? type : 'unknown'
}

const approvalPartOf = (part: unknown): ApprovalPart | undefined => {
  if (typeof part !== 'object' || part === null) return undefined
  const record = part as Record<string, unknown>
  if (record['type'] !== 'tool-approval-response') return undefined
  const approvalId = record['approvalId']
  const approved = record['approved']
  if (typeof approvalId !== 'string') throw new SdkUnsupportedError('a tool approval without an id')
  if (typeof approved !== 'boolean')
    throw new SdkUnsupportedError('a tool approval without a boolean answer')
  return { approvalId, approved }
}

const scanContent = (content: unknown): Scanned => {
  if (typeof content === 'string')
    return { texts: [content], approvals: [], unsupported: undefined }
  const scanned: Scanned = { texts: [], approvals: [], unsupported: undefined }
  if (!Array.isArray(content)) return scanned
  for (const part of content) {
    const approval = approvalPartOf(part)
    if (approval !== undefined) {
      scanned.approvals.push(approval)
      continue
    }
    if (typeOfPart(part) === 'text') {
      const text = (part as { text?: unknown }).text
      if (typeof text === 'string') scanned.texts.push(text)
      continue
    }
    scanned.unsupported ??= typeOfPart(part)
  }
  return scanned
}

const answerOf = (approval: ApprovalPart): ApprovalResponse => ({
  callId: approval.approvalId,
  approved: approval.approved,
})

const answersOf = (approvals: readonly ApprovalPart[]): ApprovalResponses | undefined => {
  const first = approvals[0]
  if (first === undefined) return undefined
  return [answerOf(first), ...approvals.slice(1).map(answerOf)]
}

const callOfScanned = (scanned: Scanned): VercelCallInput | undefined => {
  const answers = answersOf(scanned.approvals)
  if (answers !== undefined) {
    if (scanned.texts.length > 0)
      throw new SdkUnsupportedError('a message that mixes user text and a tool approval response')
    return { kind: 'approval', answers }
  }
  if (scanned.unsupported !== undefined)
    throw new SdkUnsupportedError(`a ${scanned.unsupported} message part`)
  if (scanned.texts.length === 0) return undefined
  return { kind: 'text', text: scanned.texts.join('\n') }
}

export const callInputOf = (messages: readonly ModelMessage[]): VercelCallInput => {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    if (message === undefined) continue
    const scanned = scanContent(message.content)
    if (scanned.approvals.length === 0 && message.role !== 'user') continue
    const call = callOfScanned(scanned)
    if (call !== undefined) return call
  }
  throw new SdkUnsupportedError('a user text message')
}
