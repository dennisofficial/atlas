import type { Db } from '@dltech/atlas-db'

import { EPreviewTunnelState } from './preview-state'
import { tunnelNameOf } from './preview-rows'
import type { PreviewReconcileDeps } from './preview-reconciler'

const PREVIEW_TUNNEL_PREFIX = 'atlas-'
const PREVIEW_LABEL_PATTERN = /^\d+-[0-9a-z]{10}$/

export type PreviewOrphanSummary = {
  dryRun: boolean
  tunnels: Array<{ id: string; name: string }>
  dnsRecords: Array<{ id: string; name: string }>
}

function nowOf(deps: PreviewReconcileDeps): Date {
  return deps.now?.() ?? new Date()
}

function oldEnough(args: { at: string | undefined; now: Date; graceMs: number }): boolean {
  if (args.at === undefined) return true
  const createdAt = Date.parse(args.at)
  return Number.isNaN(createdAt) || args.now.getTime() - createdAt >= args.graceMs
}

export async function previewPodsNeedingWork(
  deps: { db: Db },
  args: { limit: number },
): Promise<string[]> {
  const rows = await deps.db.query(
    deps.db.raw.sql`SELECT "podSessionId" FROM "public"."PreviewTunnel"
      WHERE "state" IN (${EPreviewTunnelState.Pending}, ${EPreviewTunnelState.Creating}, ${EPreviewTunnelState.Deleting})
         OR "syncedAt" IS NULL
      ORDER BY "updatedAt" ASC
      LIMIT ${Math.max(1, Math.trunc(args.limit))}`
      .returnsRow({ podSessionId: 'pg/text@1' })
      .build(),
  )
  return rows.map((row) => row.podSessionId)
}

export async function sweepPreviewOrphans(
  deps: PreviewReconcileDeps,
  args: { graceMs: number; dryRun: boolean },
): Promise<PreviewOrphanSummary> {
  const now = nowOf(deps)
  const rows = await deps.db.orm.public.PreviewTunnel.all()
  const tunnelNames = new Set(rows.map((row) => tunnelNameOf(row.podSessionId)))
  const routes = await deps.db.orm.public.PreviewRoute.all()
  const previewHostnames = new Set(routes.map((route) => route.hostname))
  const summary: PreviewOrphanSummary = { dryRun: args.dryRun, tunnels: [], dnsRecords: [] }
  for (const tunnel of await deps.cloudflare.listTunnels({ namePrefix: PREVIEW_TUNNEL_PREFIX })) {
    if (tunnelNames.has(tunnel.name)) continue
    if (!oldEnough({ at: tunnel.createdAt, now, graceMs: args.graceMs })) continue
    summary.tunnels.push({ id: tunnel.id, name: tunnel.name })
    if (!args.dryRun) await deps.cloudflare.deleteTunnel({ tunnelId: tunnel.id })
  }
  const records = await deps.cloudflare.listDnsRecords({ nameSuffix: `.${deps.domain}` })
  for (const record of records) {
    if (!isPreviewHostname({ hostname: record.name, domain: deps.domain })) continue
    if (previewHostnames.has(record.name)) continue
    if (!oldEnough({ at: record.createdAt, now, graceMs: args.graceMs })) continue
    summary.dnsRecords.push({ id: record.id, name: record.name })
    if (!args.dryRun) await deps.cloudflare.deleteDnsRecord({ recordId: record.id })
  }
  return summary
}

function isPreviewHostname(args: { hostname: string; domain: string }): boolean {
  const suffix = `.${args.domain}`
  if (!args.hostname.endsWith(suffix)) return false
  return PREVIEW_LABEL_PATTERN.test(args.hostname.slice(0, -suffix.length))
}
