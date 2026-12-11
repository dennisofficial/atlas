import { z } from 'zod'

import { EExecutionLocation } from '../execution/location'
import { ELocationChangeCause, EWorktreeExit } from './workspace-body'

export const workspaceEventSchemas = [
  z.object({
    type: z.literal('worktree-entered'),
    path: z.string().min(1),
    branch: z.string().min(1),
    base: z.string().min(1).optional(),
    adopted: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('worktree-exited'),
    path: z.string().min(1),
    action: z.enum(EWorktreeExit),
    returnTo: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('location-changed'),
    from: z.enum(EExecutionLocation),
    to: z.enum(EExecutionLocation),
    cwd: z.string().min(1).optional(),
    remoteUrl: z.string().min(1).nullable().optional(),
    branch: z.string().min(1).nullable().optional(),
    cause: z.enum(ELocationChangeCause).optional(),
  }),
  z.object({
    type: z.literal('directory-changed'),
    path: z.string().min(1),
    repo: z.string().min(1).nullable().optional(),
  }),
  z.object({
    type: z.literal('checkout-observed'),
    path: z.string().min(1),
    branch: z.string().min(1).nullable(),
    detached: z.boolean(),
  }),
] as const
