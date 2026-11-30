import { z } from 'zod'

export enum EMcpOauthGrantStatus {
  Connected = 'connected',
  Expired = 'expired',
  None = 'none',
}

export enum EMcpOauthBeginOutcome {
  Redirect = 'redirect',
  Connected = 'connected',
  Unsupported = 'unsupported',
}

export enum EMcpOauthAccessOutcome {
  Granted = 'granted',
  NeedsAuth = 'needs-auth',
}

export enum EMcpOauthReturnSurface {
  Web = 'web',
  Desktop = 'desktop',
  Ios = 'ios',
  Tui = 'tui',
}

const serverUrlSchema = z.url({ protocol: /^https?$/ })

export const mcpOauthServerRefSchema = z.strictObject({ serverId: z.string().min(1) })
export type McpOauthServerRef = z.infer<typeof mcpOauthServerRefSchema>

export const mcpOauthScreenSchema = z.union([
  z.strictObject({ kind: z.literal('session'), id: z.string().min(1) }),
  z.strictObject({ kind: z.literal('settings'), scope: z.literal('user') }),
  z.strictObject({
    kind: z.literal('settings'),
    scope: z.literal('project'),
    id: z.string().min(1),
  }),
  z.strictObject({
    kind: z.literal('settings'),
    scope: z.literal('group'),
    id: z.string().min(1),
  }),
])
export type McpOauthScreen = z.infer<typeof mcpOauthScreenSchema>

export const mcpOauthBeginInputSchema = mcpOauthServerRefSchema.extend({
  surface: z.enum([EMcpOauthReturnSurface.Web, EMcpOauthReturnSurface.Desktop]).optional(),
  screen: mcpOauthScreenSchema.optional(),
})
export type McpOauthBeginInput = z.infer<typeof mcpOauthBeginInputSchema>

export const mcpOauthBeginResultSchema = z.discriminatedUnion('outcome', [
  z.strictObject({
    outcome: z.literal(EMcpOauthBeginOutcome.Redirect),
    authorizationUrl: z.url(),
  }),
  z.strictObject({ outcome: z.literal(EMcpOauthBeginOutcome.Connected) }),
  z.strictObject({
    outcome: z.literal(EMcpOauthBeginOutcome.Unsupported),
    reason: z.string(),
  }),
])
export type McpOauthBeginResult = z.infer<typeof mcpOauthBeginResultSchema>

export const mcpOauthBeginForSessionInputSchema = z.strictObject({
  sessionId: z.string().min(1),
  server: z.string().min(1),
  surface: z.enum(EMcpOauthReturnSurface).optional(),
  port: z.number().int().min(1024).max(65535).optional(),
})
export type McpOauthBeginForSessionInput = z.infer<typeof mcpOauthBeginForSessionInputSchema>

export const mcpOauthServersInputSchema = z.strictObject({
  projectId: z.string().min(1).optional(),
  groupId: z.string().min(1).optional(),
})
export type McpOauthServersInput = z.infer<typeof mcpOauthServersInputSchema>

export const mcpOauthServerSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  url: z.string(),
  status: z.enum(EMcpOauthGrantStatus),
  signedInAt: z.string().optional(),
})
export type McpOauthServer = z.infer<typeof mcpOauthServerSchema>

export const mcpOauthServersResultSchema = z.strictObject({
  servers: z.array(mcpOauthServerSchema),
})
export type McpOauthServersResult = z.infer<typeof mcpOauthServersResultSchema>

export const mcpOauthAccessInputSchema = z.strictObject({
  name: z.string().min(1),
  url: serverUrlSchema,
  rejectedAccessToken: z.string().min(1).optional(),
})
export type McpOauthAccessInput = z.infer<typeof mcpOauthAccessInputSchema>

export const mcpOauthAccessResultSchema = z.discriminatedUnion('outcome', [
  z.strictObject({
    outcome: z.literal(EMcpOauthAccessOutcome.Granted),
    accessToken: z.string().min(1),
    expiresAt: z.string().optional(),
  }),
  z.strictObject({ outcome: z.literal(EMcpOauthAccessOutcome.NeedsAuth) }),
])
export type McpOauthAccessResult = z.infer<typeof mcpOauthAccessResultSchema>
