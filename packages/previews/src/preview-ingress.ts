import { type Db, type Row } from '@dltech/atlas-db'
import { type CloudflareTunnelClient } from './cloudflare-tunnel.client'
import { EPreviewTunnelState } from './preview-state'
import { dnsTargetOf, lockPreviews } from './preview-rows'

const MAX_INGRESS_ROUNDS = 3

export type PreviewIngressDeps = {
  db: Db
  cloudflare: CloudflareTunnelClient
  now: () => Date
}

type IngressRule = { hostname: string; port: number }

type IngressRules = ReadonlyArray<IngressRule>

const ruleKeyOf = (rule: IngressRule): string => `${rule.port}:${rule.hostname}`

const sameRules = (left: IngressRules, right: IngressRules): boolean => {
  if (left.length !== right.length) return false
  const want = new Set(right.map(ruleKeyOf))
  return left.every((rule) => want.has(ruleKeyOf(rule)))
}

async function routesOf(
  deps: PreviewIngressDeps,
  previewTunnelId: string,
): Promise<ReadonlyArray<Row<'PreviewRoute'>>> {
  return await deps.db.orm.public.PreviewRoute.where({ previewTunnelId }).all()
}

export async function previewIngressSynced(args: {
  deps: PreviewIngressDeps
  row: Row<'PreviewTunnel'>
  tunnelId: string
}): Promise<boolean> {
  if (args.row.state !== EPreviewTunnelState.Ready) return false
  if (args.row.syncedAt === null) return false
  if (args.row.tunnelId !== args.tunnelId) return false
  const routes = await routesOf(args.deps, args.row.id)
  return routes.every((route) => route.dnsRecordId !== null)
}

export async function syncPreviewIngress(args: {
  deps: PreviewIngressDeps
  podSessionId: string
  previewTunnelId: string
  tunnelId: string
}): Promise<void> {
  for (let round = 0; round < MAX_INGRESS_ROUNDS; round += 1) {
    const rules = await syncRoutes(args.deps, {
      previewTunnelId: args.previewTunnelId,
      tunnelId: args.tunnelId,
    })
    await markUnsynced(args)
    await args.deps.cloudflare.putIngress({ tunnelId: args.tunnelId, rules })
    if (await markSynced({ ...args, rules })) return
  }
}

async function markUnsynced(args: {
  deps: PreviewIngressDeps
  podSessionId: string
  previewTunnelId: string
}): Promise<void> {
  await args.deps.db.transaction(async (tx) => {
    await lockPreviews({ tx, podSessionId: args.podSessionId })
    await tx.orm.public.PreviewTunnel.where({ id: args.previewTunnelId }).updateAndCount({
      syncedAt: null,
    })
  })
}

async function markSynced(args: {
  deps: PreviewIngressDeps
  podSessionId: string
  previewTunnelId: string
  rules: IngressRules
}): Promise<boolean> {
  return await args.deps.db.transaction(async (tx) => {
    await lockPreviews({ tx, podSessionId: args.podSessionId })
    const routes = await tx.orm.public.PreviewRoute.where({
      previewTunnelId: args.previewTunnelId,
    }).all()
    if (!sameRules(routes, args.rules)) return false
    await tx.orm.public.PreviewTunnel.where({ id: args.previewTunnelId }).updateAndCount({
      state: EPreviewTunnelState.Ready,
      syncedAt: args.deps.now(),
      lastError: null,
    })
    return true
  })
}

async function syncRoutes(
  deps: PreviewIngressDeps,
  args: { previewTunnelId: string; tunnelId: string },
): Promise<IngressRule[]> {
  const routes = await routesOf(deps, args.previewTunnelId)
  for (const route of routes) {
    const dnsRecordId = await syncDnsRecord(deps, {
      hostname: route.hostname,
      tunnelId: args.tunnelId,
    })
    if (dnsRecordId === route.dnsRecordId) continue
    await deps.db.orm.public.PreviewRoute.where({ id: route.id }).updateAndCount({ dnsRecordId })
  }
  return routes.map((route) => ({ hostname: route.hostname, port: route.port }))
}

async function syncDnsRecord(
  deps: PreviewIngressDeps,
  args: { hostname: string; tunnelId: string },
): Promise<string> {
  const target = dnsTargetOf(args.tunnelId)
  const existing = await deps.cloudflare.findDnsRecord({ hostname: args.hostname })
  if (existing === undefined) {
    const created = await deps.cloudflare.createCname({
      hostname: args.hostname,
      tunnelId: args.tunnelId,
    })
    return created.id
  }
  if (existing.content === target) return existing.id
  await deps.cloudflare.repointCname({
    recordId: existing.id,
    hostname: args.hostname,
    tunnelId: args.tunnelId,
  })
  return existing.id
}
