import type { Attachment, ConsumedCommand, ETldrStatus } from '@dltech/atlas-core'

import type { EAuthor, EEntryKind } from './entry-kinds'

export type OperatorSaidEntry = {
  kind: EEntryKind.OperatorSaid
  author: EAuthor.Operator
  key: string
  text: string
  said: readonly string[]
  steer: boolean
  skills: readonly string[]
  files: readonly string[]
  attachments: readonly Attachment[]
  command?: ConsumedCommand | undefined
  clientId?: string | undefined
}

export type AgentSaidEntry = {
  kind: EEntryKind.AgentSaid
  author: EAuthor.Model
  key: string
  text: string
  sender: string
  senderSessionId: string | null
  attachments: readonly Attachment[]
}

export type ModelSaidEntry = {
  kind: EEntryKind.ModelSaid
  author: EAuthor.Model
  key: string
  text: string
  streaming: boolean
  interrupted: boolean
  stopped?: true
  muted: boolean
  attachments?: readonly Attachment[] | undefined
}

export type ModelThoughtEntry = {
  kind: EEntryKind.ModelThought
  author: EAuthor.Model
  key: string
  text: string
  streaming: boolean
  heldOpen: boolean
  interrupted: boolean
  stopped?: true
}

export type TldrWrittenEntry = {
  kind: EEntryKind.TldrWritten
  author: EAuthor.Model
  key: string
  text: string
  anchorSeq: number
  throughSeq: number
  status?: ETldrStatus | undefined
  streaming?: boolean
}
