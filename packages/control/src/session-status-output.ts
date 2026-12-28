import {
  AGENT37_POD_SHAPES,
  podPowerOf,
  podSizingOf,
  statusWithOpenLink,
  type InboxEntry,
  type PendingInputsState,
  type PodShape,
} from '@dltech/atlas-core'
import {
  sessionSandboxStatusSchema,
  type PodShapeViewOutput,
  type SessionCommandRow,
  type SessionStatusOutput,
} from '@dltech/atlas-protocol'

import type { LiveView } from './live-view'
import type { ControlSessionRow } from './port'
import { commandsOf, queuedRowsOf } from './queued-messages'

const shapeOf = (row: { vcpus: number | null; memoryGb: number | null }): PodShape | undefined =>
  row.vcpus === null || row.memoryGb === null
    ? undefined
    : { vcpus: row.vcpus, memoryGb: row.memoryGb }

const exactMemoryOf = (vcpus: number): number | null => {
  const memories = new Set(
    AGENT37_POD_SHAPES.filter((shape) => shape.vcpus === vcpus).map((shape) => shape.memoryGb),
  )
  return memories.size === 1 ? ([...memories][0] ?? null) : null
}

const actualShapeOf = (session: ControlSessionRow): PodShapeViewOutput | undefined => {
  if (session.podActualVcpus === null) return undefined
  return {
    vcpus: session.podActualVcpus,
    memoryGb: session.podActualMemoryGb ?? exactMemoryOf(session.podActualVcpus),
  }
}

const podDiskGbOf = (session: ControlSessionRow): number | undefined =>
  session.podDesiredDiskGb ?? undefined

export const podStatusOf = (session: ControlSessionRow | undefined): SessionStatusOutput['pod'] => {
  if (session === undefined) return undefined
  const actual = actualShapeOf(session)
  const desired = shapeOf({ vcpus: session.podDesiredVcpus, memoryGb: session.podDesiredMemoryGb })
  const diskGb = podDiskGbOf(session)
  const pending =
    desired !== undefined && session.podAppliedGeneration !== session.podSizeGeneration
  const phase =
    session.podResizeError !== null
      ? 'failed'
      : session.podWaitingSince !== null
        ? 'waiting'
        : pending
          ? 'resizing'
          : 'steady'
  return {
    ...(actual === undefined ? {} : { shape: actual, actualVcpus: actual.vcpus }),
    ...(desired === undefined ? {} : { desiredShape: desired, desiredVcpus: desired.vcpus }),
    ...(diskGb === undefined ? {} : { diskGb }),
    phase,
    ...(session.podResizeError === null ? {} : { error: session.podResizeError }),
    sizing: podSizingOf(),
  }
}

const sandboxOf = (session: ControlSessionRow | undefined): SessionStatusOutput['sandbox'] => {
  if (session === undefined || session.sandboxStatus === null) return undefined
  if (session.sandboxStatusAt === null) return undefined
  const parsed = sessionSandboxStatusSchema.safeParse({
    status: session.sandboxStatus,
    at: session.sandboxStatusAt,
    ...(session.sandboxStatusReason === null ? {} : { reason: session.sandboxStatusReason }),
  })
  return parsed.success ? parsed.data : undefined
}

const sandboxChoiceOf = (
  session: ControlSessionRow | undefined,
): Pick<SessionStatusOutput, 'credentialSource'> => {
  if (session === undefined) return {}
  return {
    credentialSource: session.credentialSource as SessionStatusOutput['credentialSource'],
  }
}

const podWithPowerOf = (args: {
  session: ControlSessionRow | undefined
  sandbox: SessionStatusOutput['sandbox']
}): SessionStatusOutput['pod'] => {
  const { session } = args
  if (session === undefined) return undefined
  const pod = podStatusOf(session)
  if (pod === undefined) return undefined
  return {
    ...pod,
    power: podPowerOf({
      sandboxStatus: args.sandbox?.status,
      sandboxStatusAt: args.sandbox?.at,
      sandboxStatusReason: args.sandbox?.reason ?? null,
      parkError: session.podParkError,
    }),
  }
}

export const statusOutputOf = (args: {
  live: LiveView
  pending: PendingInputsState
  inbox: readonly InboxEntry[]
  running: readonly SessionCommandRow[]
  session: ControlSessionRow | undefined
  openLink: boolean
}): SessionStatusOutput => {
  const { live } = args
  const sandbox = sandboxOf(args.session)
  const pod = podWithPowerOf({ session: args.session, sandbox })
  const status = statusWithOpenLink({ status: live.value.status, openLink: args.openLink })
  const queued = queuedRowsOf({ pending: args.pending, inbox: args.inbox })
  const commands = [...args.running, ...commandsOf(args.pending)]
  return {
    state: status.state,
    ...(status.reason === undefined ? {} : { reason: status.reason }),
    ...(status.since === undefined ? {} : { since: status.since }),
    ...(live.setupRunning ? { setupRunning: true } : {}),
    lease: { epoch: live.lease.epoch, holderHostId: live.lease.holderHostId, live: live.live },
    ...(sandbox === undefined ? {} : { sandbox }),
    ...sandboxChoiceOf(args.session),
    ...(queued.length === 0 ? {} : { queued }),
    ...(commands.length === 0 ? {} : { commands }),
    ...(pod === undefined ? {} : { pod }),
  }
}
