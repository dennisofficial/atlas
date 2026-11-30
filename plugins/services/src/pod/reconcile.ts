import {
  EKilledBy,
  EShellEndCause,
  EServiceStatus,
  type EventDraft,
  type ServiceLifecycle,
} from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import { lostServicesIn, OPEN_SERVICES_VIEW, type OpenServicesState } from '../core'
import { listServices } from './daemon'
import { recordServiceFrame } from './frames'
import type { ServicePodState } from './state'
import { hasEnded, outcomeOf, startedOf } from './status'

export const recordQuietEnding = async (args: {
  ctx: PluginPodContext
  state: ServicePodState
  service: ServiceLifecycle
}): Promise<void> => {
  const { ctx, state } = args
  const started = args.service.started
  const { serviceId } = started
  if (state.endings.has(serviceId)) return
  state.endings.add(serviceId)
  try {
    await ctx.history()
    if (hasEnded({ events: ctx.events(), serviceId })) return
    const journal = startedOf({ events: ctx.events(), serviceId })
    const ending: Extract<EventDraft, { type: 'service-ended' }> = {
      type: 'service-ended',
      serviceId,
      command: journal?.command ?? started.command,
      ...(journal?.description === undefined ? {} : { description: journal.description }),
      ...(started.bootId === undefined ? {} : { bootId: started.bootId }),
      status: EServiceStatus.Killed,
      killedBy: EKilledBy.Unrecorded,
      cause: EShellEndCause.PodRestarted,
      tail: '',
    }
    if (journal?.agentId !== undefined) {
      await ctx.append([{ ...ending, agentId: journal.agentId }])
      return
    }
    await ctx.notify(ending, { key: `service-ended:${serviceId}` })
  } catch (error) {
    state.endings.delete(serviceId)
    ctx.log(`services: recording the lost ending of ${serviceId} failed: ${String(error)}`)
  }
}

export const reconcileServices = async (args: {
  ctx: PluginPodContext
  state: ServicePodState
}): Promise<void> => {
  const { ctx, state } = args
  const open = lostServicesIn(ctx.view<OpenServicesState>(OPEN_SERVICES_VIEW))
  if (open.length === 0) return
  const listed = await listServices({ ctx })
  if (!listed.ok) {
    ctx.log(`services: takeover reconcile skipped, the sandbox did not answer: ${listed.reason}`)
    return
  }
  const known = new Map(listed.value.map((info) => [info.serviceId, info]))
  for (const service of open) {
    const info = known.get(service.started.serviceId)
    if (info === undefined) {
      await recordQuietEnding({ ctx, state, service })
      continue
    }
    if (outcomeOf({ info, stoppedByModel: false }).status === EServiceStatus.Running) continue
    await recordServiceFrame({
      ctx,
      state,
      frame: { kind: 'event', event: { type: 'services.ended', serviceId: info.serviceId, info } },
    })
  }
}
