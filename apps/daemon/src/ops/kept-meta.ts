import { oomMemorySchema, serviceInfoSchema, shellInfoSchema } from '@dltech/atlas-protocol'
import { z } from 'zod'

import type { Keeper } from '../keeper/client'
import type { KeptProcess } from '../keeper/kept-process'

export enum EProcessKind {
  Exec = 'exec',
  Shell = 'shell',
  Service = 'service',
  Mcp = 'mcp',
  Tunnel = 'tunnel',
}

export const execProcessId = (key: string): string => `exec:${key}`
export const shellProcessId = (shellId: string): string => `shell:${shellId}`
export const serviceProcessId = (serviceId: string): string => `service:${serviceId}`
export const mcpProcessId = (serverId: string): string => `mcp:${serverId}`

const shellEndSchema = shellInfoSchema.pick({ status: true, exitCode: true, signal: true }).extend({
  endedAt: z.string(),
  memory: oomMemorySchema.optional(),
})

const execMetaSchema = z.object({
  kind: z.literal(EProcessKind.Exec),
  key: z.string(),
  command: z.string(),
  deadlineAt: z.number().optional(),
  timeoutAt: z.number().optional(),
  timedOut: z.boolean().optional(),
  cancelled: z.boolean().optional(),
})

const shellMetaSchema = z.object({
  kind: z.literal(EProcessKind.Shell),
  shellId: z.string(),
  key: z.string(),
  command: z.string(),
  startedAt: z.string(),
  limitBytes: z.number().nullable(),
  timeoutAt: z.number().optional(),
  timedOut: z.boolean().optional(),
  killed: z.boolean().optional(),
  end: shellEndSchema.optional(),
})

const serviceMetaSchema = z.object({
  kind: z.literal(EProcessKind.Service),
  key: z.string(),
  info: serviceInfoSchema,
  ready: z.boolean(),
  healthPath: z.string().optional(),
  readyDeadlineAt: z.number().optional(),
  readyTimeoutMs: z.number().optional(),
})

const mcpMetaSchema = z.object({
  kind: z.literal(EProcessKind.Mcp),
  key: z.string(),
  serverId: z.string(),
  specHash: z.string().optional(),
})

const tunnelMetaSchema = z.object({
  kind: z.literal(EProcessKind.Tunnel),
  launchedAt: z.number(),
  upAt: z.string().optional(),
})

const metaSchema = z.discriminatedUnion('kind', [
  execMetaSchema,
  shellMetaSchema,
  serviceMetaSchema,
  mcpMetaSchema,
  tunnelMetaSchema,
])

export type ProcessMeta = z.infer<typeof metaSchema>
export type MetaOf<K extends EProcessKind> = Extract<ProcessMeta, { kind: K }>
export type ShellMeta = MetaOf<EProcessKind.Shell>
export type ExecMeta = MetaOf<EProcessKind.Exec>
export type ServiceMeta = MetaOf<EProcessKind.Service>
export type McpMeta = MetaOf<EProcessKind.Mcp>
export type TunnelMeta = MetaOf<EProcessKind.Tunnel>

const isKind = <K extends EProcessKind>(meta: ProcessMeta, kind: K): meta is MetaOf<K> =>
  meta.kind === kind

export const metaOf = <K extends EProcessKind>(args: {
  process: KeptProcess
  kind: K
}): MetaOf<K> | undefined => {
  const parsed = metaSchema.safeParse(args.process.meta)
  return parsed.success && isKind(parsed.data, args.kind) ? parsed.data : undefined
}

export const keptOf = <K extends EProcessKind>(args: {
  keeper: Keeper
  kind: K
}): Array<{ process: KeptProcess; meta: MetaOf<K> }> =>
  args.keeper.all().flatMap((process) => {
    const meta = metaOf({ process, kind: args.kind })
    return meta === undefined ? [] : [{ process, meta }]
  })

export const dropUnreadable = (keeper: Keeper): void => {
  for (const process of keeper.all()) {
    if (metaSchema.safeParse(process.meta).success) continue
    console.error(`atlas-daemon drops ${process.id}: this daemon cannot read what it is`)
    keeper.release(process.id)
  }
}
