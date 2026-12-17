import { z } from 'zod'

export enum EWireRotationPhase {
  Settling = 'settling',
  Summarising = 'summarising',
  Compacting = 'compacting',
  Done = 'done',
  Failed = 'failed',
}

export const rotationStateWireSchema = z.object({
  phase: z.enum(EWireRotationPhase),
  watermarkSeq: z.number().int().nonnegative().optional(),
  reason: z.string().nullish(),
})
export type RotationStateWire = z.infer<typeof rotationStateWireSchema>
