import type { JsonValue } from '@dltech/atlas-core'

export type SubscriptionSubject =
  | { kind: 'pull-request'; number: number }
  | { kind: 'workflow-run'; selector: string }

export type SubscriptionLeaseKey = {
  userId: string
  threadId: string
  repo: string
  subject: SubscriptionSubject
}

export type SubscriptionLease = SubscriptionLeaseKey & {
  events: readonly string[]
}

export const subscriptionSubjectKey = (subject: SubscriptionSubject): string =>
  subject.kind === 'pull-request' ? `#${subject.number}` : subject.selector

export type SubscriptionKey = {
  userId: string
  repoFullName: string
  branch: string
  threadId: string
}

export type SubscriptionDraft = SubscriptionKey & {
  sessionId: string
  provider: string
  kind: string
  prNumber: number | null
  target: JsonValue | null
  label: string
  createdBy: string
  events: readonly string[]
  expiresAt: string | null
  deadline: string | null
  createdAt: string
}

export type SubscriptionRow = SubscriptionDraft & { subscriptionId: string }

export type WrittenSubscriptionRow = { row: SubscriptionRow; inserted: boolean }

export interface SubscriptionTx {
  upsertSubscriptionLease(params: SubscriptionLease & { expiresAt: string }): Promise<void>
  deleteSubscriptionLease(params: SubscriptionLeaseKey): Promise<boolean>
  lockSubscriptionKey(key: SubscriptionKey): Promise<void>
  findSubscription(key: SubscriptionKey): Promise<SubscriptionRow | undefined>
  readSubscription(subscriptionId: string): Promise<SubscriptionRow | undefined>
  readSessionSubscriptionRows(sessionId: string): Promise<SubscriptionRow[]>
  insertSubscriptionRow(row: SubscriptionDraft): Promise<WrittenSubscriptionRow>
  updateSubscriptionRow(params: {
    subscriptionId: string
    repoFullName: string
    provider: string
    target: JsonValue
    label: string
    events: readonly string[]
    expiresAt: string | null
    deadline: string | null
  }): Promise<boolean>
  deleteSubscriptionRow(subscriptionId: string): Promise<boolean>
  deleteSubscriptionRowIfEndedBefore(params: {
    subscriptionId: string
    at: string
  }): Promise<boolean>
}
