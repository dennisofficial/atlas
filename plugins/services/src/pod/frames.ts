import type { EventDraft } from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'
import type { DaemonEventFrame } from '@dltech/atlas-protocol'

import { readServiceLog } from './daemon'
import { capturePreviewRedial } from './preview-analytics'
import { sessionLaunchOf } from './session-launches'
import type { ServicePodState } from './state'
import { hasEnded, hasReady, outcomeOf, startedOf } from './status'

export const TAIL_BYTES = 2_048

const tailOf = async (args: { ctx: PluginPodContext; serviceId: string }): Promise<string> => {
  const sized = await readServiceLog({
    ctx: args.ctx,
    serviceId: args.serviceId,
    offset: 0,
    limit: 1,
  })
  if (!sized.ok || sized.value.totalBytes === 0) return ''
  const { totalBytes } = sized.value
  const read = await readServiceLog({
    ctx: args.ctx,
    serviceId: args.serviceId,
    offset: Math.max(0, totalBytes - TAIL_BYTES),
    limit: TAIL_BYTES,
  })
  if (!read.ok) return ''
  return Buffer.from(read.value.bytes, 'base64').toString('utf8')
}

const launchOf = (args: {
  ctx: PluginPodContext
  state: ServicePodState
  serviceId: string
}): Promise<void> | undefined =>
  args.state.starting.get(args.serviceId) ??
  sessionLaunchOf({ sessionId: args.ctx.sessionId, serviceId: args.serviceId })

const ownsService = (args: {
  ctx: PluginPodContext
  state: ServicePodState
  serviceId: string
}): boolean =>
  args.ctx.subAgent === undefined ||
  args.state.starting.has(args.serviceId) ||
  startedOf({ events: args.ctx.events(), serviceId: args.serviceId }) !== undefined

const recordReady = async (args: {
  ctx: PluginPodContext
  state: ServicePodState
  serviceId: string
}): Promise<void> => {
  const { ctx, state, serviceId } = args
  try {
    await ctx.history()
    if (!ownsService(args) || state.readies.has(serviceId)) return
    state.readies.add(serviceId)
    await launchOf({ ctx, state, serviceId })
    if (hasReady({ events: ctx.events(), serviceId })) return
    await ctx.append([{ type: 'service-ready', serviceId }])
  } catch (error) {
    state.readies.delete(serviceId)
    ctx.log(`services: recording ${serviceId} ready failed: ${String(error)}`)
  }
}

const recordEnded = async (args: {
  ctx: PluginPodContext
  state: ServicePodState
  event: Extract<DaemonEventFrame['event'], { type: 'services.ended' }>
}): Promise<void> => {
  const { ctx, state, event } = args
  const { serviceId, info } = event
  try {
    await ctx.history()
    if (!ownsService({ ctx, state, serviceId }) || state.endings.has(serviceId)) return
    state.endings.add(serviceId)
    await launchOf({ ctx, state, serviceId })
    if (hasEnded({ events: ctx.events(), serviceId })) return
    const started = startedOf({ events: ctx.events(), serviceId })
    const outcome = outcomeOf({
      info,
      stoppedByModel: state.stopping.has(serviceId),
    })
    const tail = await tailOf({ ctx, serviceId })
    const ending: Extract<EventDraft, { type: 'service-ended' }> = {
      type: 'service-ended',
      serviceId,
      command: started?.command ?? info.command,
      ...(started?.description === undefined ? {} : { description: started.description }),
      status: outcome.status,
      ...(outcome.killedBy === undefined ? {} : { killedBy: outcome.killedBy }),
      ...(outcome.exitCode === undefined ? {} : { exitCode: outcome.exitCode }),
      ...(outcome.memory === undefined ? {} : { memory: outcome.memory }),
      tail,
      ...(state.restarting.has(serviceId) ? { restarting: true as const } : {}),
    }
    if (started?.agentId !== undefined) {
      await ctx.append([{ ...ending, agentId: started.agentId }])
      return
    }
    await ctx.notify(ending, { key: `service-ended:${serviceId}` })
  } catch (error) {
    state.endings.delete(serviceId)
    ctx.log(`services: recording the ending of ${serviceId} failed: ${String(error)}`)
  }
}

export const recordServiceFrame = async (args: {
  ctx: PluginPodContext
  state: ServicePodState
  frame: DaemonEventFrame
}): Promise<void> => {
  const { ctx, state, frame } = args
  if (frame.event.type === 'previews.redialed') {
    capturePreviewRedial({ ctx, redial: frame.event })
    return
  }
  if (frame.event.type === 'services.ready') {
    await recordReady({ ctx, state, serviceId: frame.event.serviceId })
    return
  }
  if (frame.event.type === 'services.ended') {
    await recordEnded({ ctx, state, event: frame.event })
  }
}
