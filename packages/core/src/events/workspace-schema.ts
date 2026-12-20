import { z } from 'zod'

import { EExecutionLocation } from '../execution/location'
import { ELocationChangeCause, EWorktreeExit } from './workspace-body'

export const workspaceEventSchemas = [
  z.object({
    type: z.literal('worktree-entered'),
    path: z.string(),
    branch: z.string(),
    base: z.string().optional(),
    adopted: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('worktree-exited'),
    path: z.string(),
    action: z.enum(EWorktreeExit),
    returnTo: z.string().optional(),
  }),
  z.object({
    type: z.literal('location-changed'),
    from: z.enum(EExecutionLocation),
    to: z.enum(EExecutionLocation),
    cwd: z.string().optional(),
    remoteUrl: z.string().nullable().optional(),
    branch: z.string().nullable().optional(),
    cause: z.enum(ELocationChangeCause).optional(),
  }),
  z.object({
    type: z.literal('directory-changed'),
    path: z.string(),
    repo: z.string().nullable().optional(),
  }),
  z.object({
    type: z.literal('checkout-observed'),
    path: z.string(),
    branch: z.string().nullable(),
    detached: z.boolean(),
  }),
] as const
