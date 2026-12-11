import { z } from 'zod'

import { ELane } from '../context/envelope'
import { jsonValueSchema } from '../json/schema'
import { EDecision } from './tool-body'
import { callIdSchema } from './ids'
import { stepUsageSchema, toolResultPartSchema } from './part-schema'

// Zod 4 requires a z.unknown() key to be present, where Zod 3 inferred it optional. A tool call or
// result whose input or output is undefined loses the key to JSON.stringify, so both must say .optional()
// or the stored row stops decoding.
export const toolEventSchemas = [
  z.object({
    type: z.literal('tool-called'),
    callId: callIdSchema,
    name: z.string(),
    input: z.unknown().optional(),
    ordinal: z.number().int().nonnegative(),
    precedingParts: z.number().int().nonnegative().optional(),
    cwd: z.string().optional(),
    usage: stepUsageSchema.optional(),
  }),
  z.object({
    type: z.literal('tool-dispatched'),
    callId: callIdSchema,
    name: z.string(),
    bootId: z.string().min(1).optional(),
    detached: z.literal(true).optional(),
  }),
  z.object({
    type: z.literal('tool-parked'),
    callId: callIdSchema,
    name: z.string(),
    request: jsonValueSchema.optional(),
  }),
  z.object({
    type: z.literal('tool-result'),
    callId: callIdSchema,
    name: z.string(),
    output: z.unknown().optional(),
    modelText: z.string().optional(),
    envelopeLane: z.enum(ELane).optional(),
    envelopeSource: z.string().optional(),
    envelopeBody: z.string().optional(),
    modelParts: z.array(toolResultPartSchema).optional(),
    error: z.object({ message: z.string() }).optional(),
    interrupted: z.boolean().optional(),
    discoveredTools: z.array(z.string()).optional(),
    qualityReviews: z.array(z.unknown()).optional(),
    usage: stepUsageSchema.optional(),
  }),
  z.object({
    type: z.literal('tool-denied'),
    callId: callIdSchema,
    name: z.string(),
    reason: z.string(),
    interrupted: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('approval-requested'),
    callId: callIdSchema,
    reason: z.string(),
  }),
  z.object({
    type: z.literal('approval-answered'),
    callId: callIdSchema,
    decision: z.enum(EDecision),
    editedInput: z.unknown().optional(),
  }),
] as const
