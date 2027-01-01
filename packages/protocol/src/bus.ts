import { ECloudSetting, EStepEndReason } from '@dltech/atlas-core'
import { z } from 'zod'

import { EStreamBlockKind } from './stream-constants'
import { streamStepKeySchema } from './stream-step-key'

export const PG_WAKE_CHANNEL = 'atlas_session_wake'

export const PG_CHANGE_CHANNEL = 'atlas_session_changed'

export const PG_HOST_CHANGE_CHANNEL = 'atlas_host_change'

export const PG_CLOUD_CHANGED_CHANNEL = 'atlas_session_cloud_changed'

export const cloudChangedSchema = z.strictObject({
  sessionId: z.string().min(1),
  settings: z.array(z.enum(ECloudSetting)).min(1),
})

export type CloudChanged = z.infer<typeof cloudChangedSchema>

export const cloudChangedOfPayload = (payload: string): CloudChanged | undefined => {
  try {
    const parsed = cloudChangedSchema.safeParse(JSON.parse(payload))
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

export const PG_BACKLOG_CHANGED_CHANNEL = 'atlas_backlog_changed'

export const backlogChangedSchema = z.strictObject({
  userId: z.string().min(1),
  projectId: z.string().min(1),
})

export type BacklogChanged = z.infer<typeof backlogChangedSchema>

export const backlogChangedOfPayload = (payload: string): BacklogChanged | undefined => {
  try {
    const parsed = backlogChangedSchema.safeParse(JSON.parse(payload))
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

export const PG_ROUTINES_CHANGED_CHANNEL = 'atlas_routines_changed'

export const routinesChangedSchema = z.strictObject({
  userId: z.string().min(1),
  projectId: z.string().min(1),
})

export type RoutinesChanged = z.infer<typeof routinesChangedSchema>

export const routinesChangedOfPayload = (payload: string): RoutinesChanged | undefined => {
  try {
    const parsed = routinesChangedSchema.safeParse(JSON.parse(payload))
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

export const PG_PROJECTS_CHANGED_CHANNEL = 'atlas_projects_changed'

export const projectsChangedSchema = z.strictObject({ userId: z.string().min(1) })

export type ProjectsChanged = z.infer<typeof projectsChangedSchema>

export const projectsChangedOfPayload = (payload: string): ProjectsChanged | undefined => {
  try {
    const parsed = projectsChangedSchema.safeParse(JSON.parse(payload))
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

export const PG_PRESENCE_LOCK_NAMESPACE = 1095060563

export const PANEL_HOLD_CHANNEL = 'atlas_panel_hold'

export const panelHoldSchema = z.strictObject({
  sessionId: z.string().min(1),
  ttlMs: z.number().int().positive(),
})

export type PanelHold = z.infer<typeof panelHoldSchema>

export const panelHoldKey = (sessionId: string): string => `atlas:panel-hold:${sessionId}`

export const POD_METRICS_WATCH_CHANNEL = 'atlas_pod_metrics_watch'

export const podMetricsWatchSchema = z.strictObject({
  sessionId: z.string().min(1),
  watcherId: z.string().min(1),
  ttlMs: z.number().int().positive(),
})

export type PodMetricsWatch = z.infer<typeof podMetricsWatchSchema>

export const podMetricsChannel = (sessionId: string): string => `atlas:pod-metrics:${sessionId}`

export const sessionLiveChannel = (sessionId: string): string => `atlas:session-live:${sessionId}`

export const sessionLiveBufferKey = (sessionId: string): string =>
  `atlas:session-live-buf:${sessionId}`

export const sessionShellBacklogKey = (sessionId: string): string =>
  `atlas:session-shell-backlog:${sessionId}`

export const SHELL_BACKLOG_FRAMES = 256

export const SHELL_BACKLOG_TTL_SECONDS = 600

const SETUP_OUTPUT_CALL_PREFIX = 'setup:'

export const setupOutputCallId = (sessionId: string): string =>
  `${SETUP_OUTPUT_CALL_PREFIX}${sessionId}`

export const isSetupOutputCallId = (callId: string): boolean =>
  callId.startsWith(SETUP_OUTPUT_CALL_PREFIX)

export const frameStampSchema = z.strictObject({
  epoch: z.number().int().min(0),
  n: z.number().int().min(0),
})

export type FrameStamp = z.infer<typeof frameStampSchema>

export const compareFrameStamp = (args: { left: FrameStamp; right: FrameStamp }): number =>
  args.left.epoch - args.right.epoch || args.left.n - args.right.n

export const liveFrameSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('tool-output'), callId: z.string().min(1), text: z.string() }),
  z.strictObject({
    type: z.literal('shell-output'),
    shellId: z.string().min(1),
    offset: z.number().int().min(0),
    text: z.string(),
  }),
  z.strictObject({
    type: z.literal('retrying'),
    attempt: z.number().int().min(1),
    maxAttempts: z.number().int().min(1),
    reason: z.string().min(1),
    delayMs: z.number().min(0),
  }),
  z.strictObject({
    type: z.literal('step-start'),
    key: streamStepKeySchema,
    afterSeq: z.number().int().min(0),
    at: frameStampSchema,
  }),
  z.strictObject({
    type: z.literal('delta'),
    key: streamStepKeySchema,
    block: z.string().min(1),
    kind: z.enum(EStreamBlockKind),
    tool: z.string().min(1).optional(),
    from: z.number().int().min(0),
    text: z.string(),
    at: frameStampSchema,
  }),
  z.strictObject({
    type: z.literal('step-end'),
    key: streamStepKeySchema,
    reason: z.enum(EStepEndReason),
    at: frameStampSchema,
  }),
])

export type LiveFrame = z.infer<typeof liveFrameSchema>

export enum ESessionChangeDomain {
  Record = 'record',
  Worktree = 'worktree',
  PullRequest = 'pull-request',
}

export const sessionChangeSchema = z.strictObject({
  sessionId: z.string().min(1),
  threadId: z.string().min(1).optional(),
  headSeq: z.number().int().min(0).optional(),
  domains: z.array(z.enum(ESessionChangeDomain)).optional(),
})

export type SessionChange = z.infer<typeof sessionChangeSchema>
