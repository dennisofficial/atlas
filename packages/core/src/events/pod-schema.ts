import { z } from 'zod'

import { EOomScope } from '../pod/pod-oom'
import { EPodResizeNotice } from '../pod/pod-resize-notice'
import { ESetupPhase } from '../workspace/setup-notice'
import { oomMemorySchema } from './shell-schema'

export const podEventSchemas = [
  z.object({
    type: z.literal('pod-ran-out-of-memory'),
    incidentId: z.string().min(1),
    scope: z.enum(EOomScope),
    command: z.string().min(1).optional(),
    processes: z.number().int().positive(),
    memory: oomMemorySchema,
  }),
  z.object({
    type: z.literal('pod-resize-started'),
    vcpus: z.number().int().positive(),
    memoryGb: z.number().int().positive(),
    diskGb: z.number().int().positive().optional(),
    generation: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal('pod-resized'),
    vcpus: z.number().int().positive(),
    memoryGb: z.number().int().positive(),
    diskGb: z.number().int().positive().optional(),
    generation: z.number().int().nonnegative(),
    outcome: z.enum(EPodResizeNotice),
    error: z.string().optional(),
  }),
  z.object({
    type: z.literal('sandbox-setup-reported'),
    text: z.string(),
    failed: z.boolean(),
    phase: z.enum(ESetupPhase).optional(),
  }),
] as const
