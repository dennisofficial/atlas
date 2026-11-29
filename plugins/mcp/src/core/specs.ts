import { EDefinitionOrigin } from '@dltech/atlas-core'
import { z } from 'zod'

export const MCP_NAME_PATTERN = /^[a-zA-Z0-9_-]+$/

export const MCP_TRANSPORT_FIELD = 'transport'

const nameSchema = z
  .string()
  .min(1, 'a server name cannot be empty')
  .regex(
    MCP_NAME_PATTERN,
    'a server name holds only letters, digits, underscores and hyphens, because the model reads it verbatim in tool names',
  )

const stdioTransportSchema = z.strictObject({
  kind: z.literal('stdio'),
  command: z.string().min(1, 'a stdio server needs a command to spawn'),
  args: z.array(z.string()).optional(),
  env: z.record(z.string(), z.string()).optional(),
})

const httpTransportSchema = z.strictObject({
  kind: z.literal('http'),
  url: z.url({
    protocol: /^https?$/,
    error: 'an http server url must start with http:// or https://',
  }),
  headers: z.record(z.string(), z.string()).optional(),
})

export const mcpTransportSchema = z.discriminatedUnion('kind', [
  stdioTransportSchema,
  httpTransportSchema,
])

export type McpTransport = z.infer<typeof mcpTransportSchema>

export type McpStdioTransport = Extract<McpTransport, { kind: 'stdio' }>

export type McpHttpTransport = Extract<McpTransport, { kind: 'http' }>

export const mcpSpecSchema = z
  .strictObject({
    name: nameSchema,
    transport: mcpTransportSchema.optional(),
    disabled: z.boolean().optional(),
    proxy: z.boolean().optional(),
  })
  .check((ctx) => {
    if (ctx.value.disabled === true || ctx.value.transport !== undefined) return
    ctx.issues.push({
      code: 'custom',
      input: ctx.value,
      path: [MCP_TRANSPORT_FIELD],
      message: 'a server that is not disabled needs a transport',
    })
  })

export type McpEntry = z.infer<typeof mcpSpecSchema>

export enum EMcpRejection {
  Unreadable = 'unreadable',
  BadEntry = 'bad-entry',
}

export type McpRejection = {
  rejection: EMcpRejection
  name: string | undefined
  definedIn: string
  origin: EDefinitionOrigin
  detail: string
}

export type LoadedMcpEntry = McpEntry & {
  origin: EDefinitionOrigin
  definedIn: string
  source: 'cloud'
  accessToken?: string
}

export type McpSourceRead = {
  entries: readonly LoadedMcpEntry[]
  rejections: readonly McpRejection[]
}

const MAX_REPORTED_ISSUES = 5

const formatIssues = (
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): string =>
  issues
    .slice(0, MAX_REPORTED_ISSUES)
    .map((issue) => {
      const field = issue.path.map(String).join('.')
      return field === '' ? issue.message : `${field}: ${issue.message}`
    })
    .join('; ')

export type McpCloudRow = {
  source: 'user' | 'group' | 'project'
  spec: unknown
  accessToken?: string
}

const CLOUD_ORIGIN: Readonly<Record<McpCloudRow['source'], EDefinitionOrigin>> = {
  user: EDefinitionOrigin.User,
  group: EDefinitionOrigin.Group,
  project: EDefinitionOrigin.Project,
}

export const parseMcpRows = (args: {
  rows: readonly McpCloudRow[]
  definedIn: string
}): McpSourceRead => {
  const entries: LoadedMcpEntry[] = []
  const rejections: McpRejection[] = []

  for (const row of args.rows) {
    const origin = CLOUD_ORIGIN[row.source]
    const parsed = mcpSpecSchema.safeParse(row.spec)
    if (parsed.success) {
      entries.push({
        ...parsed.data,
        origin,
        definedIn: args.definedIn,
        source: 'cloud',
        ...(row.accessToken === undefined ? {} : { accessToken: row.accessToken }),
      })
      continue
    }
    rejections.push({
      rejection: EMcpRejection.BadEntry,
      name: undefined,
      definedIn: args.definedIn,
      origin,
      detail: formatIssues(parsed.error.issues),
    })
  }

  return { entries, rejections }
}
