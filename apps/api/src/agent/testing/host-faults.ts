import { ControlPlane, RecordCorruptError } from '@dltech/atlas-control'
import {
  COMMAND_OUTCOME_EVENT_TYPES,
  EMessageOrigin,
  TEAMMATE_RELAY_PAID_KIND,
} from '@dltech/atlas-core'
import type { LogPort } from '@dltech/atlas-observability'
import { INBOX_KIND_MESSAGE } from '@dltech/atlas-protocol'

import type { SandboxProvider } from '@dltech/atlas-pods/sandbox/sandbox-provider'

export enum EHostFault {
  TurnThrowsOnce = 'turn-throws-once',
  RevokeThrowsTwice = 'revoke-throws-twice',
  PodDeadlineThrowsOnce = 'pod-deadline-throws-once',
  PostDuringRevoke = 'post-during-revoke',
  SpyWake = 'spy-wake',
  CommandOutcomeHangs = 'command-outcome-hangs',
  ToolResultHangs = 'tool-result-hangs',
  ReportToSpawnerHangs = 'report-to-spawner-hangs',
  RelayPaidHangs = 'relay-paid-hangs',
}

export const hostFaultOf = (raw: string | undefined): EHostFault | undefined => {
  if (raw === undefined || raw === '') return undefined
  const found = Object.values(EHostFault).find((fault) => fault === raw)
  if (found === undefined) throw new Error(`FAULT is not a known fault: ${raw}`)
  return found
}

type Append = ControlPlane['append']
type Revoke = (
  params: Parameters<ControlPlane['revoke']>[0] & { epoch: number },
) => Promise<unknown>

const announce = (args: { log: LogPort; message: string }): void =>
  args.log.info({ source: 'host-fault', message: args.message })

const turnThrowsOnce = (args: { plane: ControlPlane; log: LogPort }): Append => {
  let thrown = false
  return async (params) => {
    if (thrown) return args.plane.append(params)
    thrown = true
    announce({ log: args.log, message: 'fault: turn append throws' })
    throw new RecordCorruptError('injected turn fault')
  }
}

const commandOutcomeHangs = (args: { plane: ControlPlane; log: LogPort }): Append => {
  return async (params) => {
    const isOutcome = params.events.some(
      (event) =>
        typeof event === 'object' &&
        event !== null &&
        'type' in event &&
        typeof event.type === 'string' &&
        COMMAND_OUTCOME_EVENT_TYPES.has(event.type),
    )
    if (!isOutcome) return args.plane.append(params)
    announce({ log: args.log, message: 'fault: command outcome hangs' })
    return new Promise<never>(() => {})
  }
}

const toolResultHangs = (args: { plane: ControlPlane; log: LogPort }): Append => {
  return async (params) => {
    const isResult = params.events.some(
      (event) =>
        typeof event === 'object' &&
        event !== null &&
        'type' in event &&
        event.type === 'tool-result',
    )
    if (!isResult) return args.plane.append(params)
    announce({ log: args.log, message: 'fault: tool-result append hangs' })
    return new Promise<never>(() => {})
  }
}

const relayPaidHangs = (args: { plane: ControlPlane; log: LogPort }): Append => {
  return async (params) => {
    const isPaid = params.events.some(
      (event) =>
        typeof event === 'object' &&
        event !== null &&
        'kind' in event &&
        event.kind === TEAMMATE_RELAY_PAID_KIND,
    )
    if (!isPaid) return args.plane.append(params)
    announce({ log: args.log, message: 'fault: relay paid append hangs' })
    return new Promise<never>(() => {})
  }
}

const revokeThrowsTwice = (args: { plane: ControlPlane; log: LogPort }): Revoke => {
  const thrownBySession = new Map<string, number>()
  return async (params) => {
    const thrown = (thrownBySession.get(params.sessionId) ?? 0) + 1
    if (thrown > 2) return args.plane.revoke(params)
    thrownBySession.set(params.sessionId, thrown)
    announce({ log: args.log, message: `fault: revoke throws ${thrown}` })
    throw new Error('injected revoke failure')
  }
}

const postDuringRevoke = (args: { plane: ControlPlane; log: LogPort }): Revoke => {
  const postedTo = new Set<string>()
  return async (params) => {
    if (!postedTo.has(params.sessionId)) {
      postedTo.add(params.sessionId)
      await args.plane.post({
        sessionId: params.sessionId,
        kind: INBOX_KIND_MESSAGE,
        payload: JSON.stringify({ text: 'late message', via: EMessageOrigin.Operator }),
      })
      announce({ log: args.log, message: 'fault: posted during revoke' })
    }
    return args.plane.revoke(params)
  }
}

const overridesOf = (args: {
  plane: ControlPlane
  fault: EHostFault
  log: LogPort
}): Record<string, unknown> => {
  const { plane, fault, log } = args
  const spyWake = {
    wake: (params: Parameters<ControlPlane['wake']>[0]) => {
      announce({ log, message: 'fault: plane.wake called' })
      return plane.wake(params)
    },
  }
  if (fault === EHostFault.TurnThrowsOnce) return { ...spyWake, append: turnThrowsOnce(args) }
  if (fault === EHostFault.CommandOutcomeHangs) {
    return { ...spyWake, append: commandOutcomeHangs(args) }
  }
  if (fault === EHostFault.ToolResultHangs) {
    return { ...spyWake, append: toolResultHangs(args) }
  }
  if (fault === EHostFault.ReportToSpawnerHangs) {
    return {
      ...spyWake,
      reportToSpawner: async () => {
        announce({ log, message: 'fault: report to spawner hangs' })
        return new Promise<never>(() => {})
      },
    }
  }
  if (fault === EHostFault.RelayPaidHangs) return { ...spyWake, append: relayPaidHangs(args) }
  if (fault === EHostFault.RevokeThrowsTwice) return { ...spyWake, revoke: revokeThrowsTwice(args) }
  if (fault === EHostFault.PostDuringRevoke) return { ...spyWake, revoke: postDuringRevoke(args) }
  return spyWake
}

export const faultedPlane = (args: {
  plane: ControlPlane
  fault: EHostFault | undefined
  log: LogPort
}): ControlPlane => {
  if (args.fault === undefined) return args.plane
  const overrides = overridesOf({ plane: args.plane, fault: args.fault, log: args.log })
  return new Proxy(args.plane, {
    get(target, prop) {
      if (typeof prop === 'string' && prop in overrides) return overrides[prop]
      const value: unknown = Reflect.get(target, prop)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
}

export const faultSandbox = (args: {
  sandbox: SandboxProvider
  fault: EHostFault | undefined
  log: LogPort
}): void => {
  if (args.fault !== EHostFault.PodDeadlineThrowsOnce) return
  const { sandbox, log } = args
  const keepAlive = sandbox.keepAlive.bind(sandbox)
  let thrown = false
  sandbox.keepAlive = async (params) => {
    if (thrown) return keepAlive(params)
    thrown = true
    announce({ log, message: 'fault: pod deadline throws' })
    throw new Error('injected pod deadline failure')
  }
}
