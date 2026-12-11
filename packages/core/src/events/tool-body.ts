import type { ELane } from '../context/envelope'
import type { JsonValue } from '../json/value'
import type { UserContentPart } from '../message/parts'
import type { StepReading } from './body'
import type { CallId } from './ids'

export enum EDecision {
  Allow = 'allow',
  Deny = 'deny',
}

export type ToolEventBody =
  | {
      type: 'tool-called'
      callId: CallId
      name: string
      input?: unknown
      ordinal: number
      precedingParts?: number | undefined
      cwd?: string | undefined
      usage?: StepReading | undefined
    }
  | {
      type: 'tool-dispatched'
      callId: CallId
      name: string
      bootId?: string | undefined
      detached?: true | undefined
    }
  | {
      type: 'tool-parked'
      callId: CallId
      name: string
      request?: JsonValue | undefined
    }
  | {
      type: 'tool-result'
      callId: CallId
      name: string
      output?: unknown
      modelText?: string | undefined
      envelopeLane?: ELane | undefined
      envelopeSource?: string | undefined
      envelopeBody?: string | undefined
      modelParts?: readonly UserContentPart[] | undefined
      error?: { message: string } | undefined
      interrupted?: boolean | undefined
      discoveredTools?: readonly string[] | undefined
      usage?: StepReading | undefined
    }
  | {
      type: 'tool-denied'
      callId: CallId
      name: string
      reason: string
      interrupted?: boolean | undefined
    }
  | { type: 'approval-requested'; callId: CallId; reason: string }
  | { type: 'approval-answered'; callId: CallId; decision: EDecision; editedInput?: unknown }
