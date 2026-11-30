import type { ApiClient } from '@dltech/atlas-api-router'

export type McpOauthBeginInput = Parameters<ApiClient['mcpOauth']['begin']['mutate']>[0]
export type McpOauthBeginResult = Awaited<ReturnType<ApiClient['mcpOauth']['begin']['mutate']>>
export type McpOauthBeginForSessionInput = Parameters<
  ApiClient['mcpOauth']['beginForSession']['mutate']
>[0]
export type McpOauthBeginForSessionResult = Awaited<
  ReturnType<ApiClient['mcpOauth']['beginForSession']['mutate']>
>

export type SessionMcpOauthApi = {
  mcpOauthBegin(input: McpOauthBeginInput): Promise<McpOauthBeginResult>
  mcpOauthBeginForSession(
    input: McpOauthBeginForSessionInput,
  ): Promise<McpOauthBeginForSessionResult>
}

export const sessionMcpOauthApiOf = (args: {
  api: ApiClient
  guarded: <T>(run: () => Promise<T>) => Promise<T>
}): SessionMcpOauthApi => ({
  mcpOauthBegin: (input) => args.guarded(() => args.api.mcpOauth.begin.mutate(input)),
  mcpOauthBeginForSession: (input) =>
    args.guarded(() => args.api.mcpOauth.beginForSession.mutate(input)),
})
