import type { EAuthor, EEntryKind } from './entry-kinds'

export type OperatorInputEntry = {
  kind: EEntryKind.OperatorInput
  author: EAuthor.Model
  key: string
  text: string
}

export type OperatorRequestState =
  | 'pending'
  | 'delivered'
  | 'cancelled'
  | 'abandoned'
  | 'expired'
  | 'failed'

export type OperatorRequestEntry = {
  kind: EEntryKind.OperatorRequest
  author: EAuthor.Model
  key: string
  text: string
  callId: string
  prompt: string
  shellId?: string | undefined
  state: OperatorRequestState
  path?: string | undefined
  bytes?: number | undefined
  reason?: string | undefined
}

export type SignInEntry = {
  kind: EEntryKind.SignIn
  author: EAuthor.Model
  key: string
  text: string
  subject: string
  title: string
  sessionId: string
  url: string
  expiresAt?: string | undefined
  result?: 'connected' | 'failed' | undefined
  reason?: string | undefined
}
