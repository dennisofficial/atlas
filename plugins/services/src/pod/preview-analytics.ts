import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'
import { ECallStatus, type PreviewTunnelRedial } from '@dltech/atlas-protocol'

const CAPTURED_LIMIT = 500
const capturedIds = new Set<string>()

const remember = (id: string): void => {
  capturedIds.add(id)
  if (capturedIds.size <= CAPTURED_LIMIT) return
  const oldest = capturedIds.values().next().value
  if (oldest !== undefined) capturedIds.delete(oldest)
}

export const capturePreviewRedial = (args: {
  ctx: PluginPodContext
  redial: PreviewTunnelRedial
}): void => {
  const { ctx, redial } = args
  if (capturedIds.has(redial.id)) return
  ctx.analytics.capture({
    event: 'preview_tunnel_redial',
    properties: {
      redial_id: redial.id,
      reason: redial.reason,
      gap_ms: redial.gapMs,
      skew_ms: redial.skewMs,
      stop_ms: redial.stopMs,
      register_ms: redial.registerMs,
      ok: redial.ok,
    },
  })
  remember(redial.id)
}

export const captureLastPreviewRedial = async (ctx: PluginPodContext): Promise<void> => {
  try {
    const result = await ctx.call({ op: 'previews.status' })
    if (result.status !== ECallStatus.Ok || result.op !== 'previews.status') return
    if (result.value.lastRedial === undefined) return
    capturePreviewRedial({ ctx, redial: result.value.lastRedial })
  } catch (error) {
    ctx.log(`services: reading the last preview redial failed: ${String(error)}`)
  }
}
