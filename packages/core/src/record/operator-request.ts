import { z } from 'zod'

export const OPERATOR_INPUT_TOOL = 'operator_input'
export const OPERATOR_SHELL_INPUT_TOOL = 'operator_shell_input'
export const OPERATOR_TOOL_NAMES: readonly string[] = [
  OPERATOR_INPUT_TOOL,
  OPERATOR_SHELL_INPUT_TOOL,
]

export enum EOperatorRequestKind {
  Input = 'input',
  Shell = 'shell',
}

export enum EOperatorRequestOutcome {
  Delivered = 'delivered',
  Cancelled = 'cancelled',
  Abandoned = 'abandoned',
  Expired = 'expired',
  Failed = 'failed',
}

export const operatorRequestSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal(EOperatorRequestKind.Input),
    prompt: z.string().min(1),
  }),
  z.strictObject({
    kind: z.literal(EOperatorRequestKind.Shell),
    prompt: z.string().min(1),
    shellId: z.string().min(1),
  }),
])

export type OperatorRequest = z.output<typeof operatorRequestSchema>

export const operatorAnswerPayloadSchema = z.union([
  z.strictObject({ callId: z.string().min(1), sealedValue: z.string().min(1) }),
  z.strictObject({ callId: z.string().min(1), cancel: z.literal(true) }),
])

export type OperatorAnswerPayload = z.output<typeof operatorAnswerPayloadSchema>

export const operatorOutcomeSchema = z.strictObject({
  outcome: z.enum(EOperatorRequestOutcome),
  path: z.string().min(1).optional(),
  bytes: z.number().int().min(0).optional(),
  reason: z.string().min(1).optional(),
})

export type OperatorOutcome = z.output<typeof operatorOutcomeSchema>
