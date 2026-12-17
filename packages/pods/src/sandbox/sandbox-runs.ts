import { randomUUID } from 'node:crypto'

import { ESandboxCostProvider, type SandboxCompute } from '@dltech/atlas-core'
import { PostgresSandboxRunStore, sandboxRunRecorderOf } from '@dltech/atlas-control'
import { db } from '@dltech/atlas-db'

import { agent37ShapeOfSetting } from './agent37/agent37-resize'
import type { SandboxProvider, SandboxTarget } from './sandbox-provider'

const sandboxRunStore = new PostgresSandboxRunStore(db)

export const sandboxRuns = sandboxRunRecorderOf({
  store: sandboxRunStore,
  ids: () => randomUUID(),
  now: () => Date.now(),
})

export const sandboxPodSizeOf = (args: {
  vcpus: number
  memoryGb?: number | undefined
  diskGb?: number | undefined
}): { vcpus: number; memoryGb: number; diskGb: number } => {
  const shape = agent37ShapeOfSetting({
    vcpus: args.vcpus,
    ...(args.memoryGb === undefined ? {} : { memoryGb: args.memoryGb }),
  })
  return { vcpus: shape.cpu, memoryGb: shape.memory, diskGb: args.diskGb ?? 0 }
}

const instanceIdOf = async (args: {
  sandbox: SandboxProvider
  target: SandboxTarget
}): Promise<string | undefined> => {
  try {
    return await args.sandbox.instanceIdOf({ target: args.target })
  } catch {
    return undefined
  }
}

const diskGbOf = (sandbox: SandboxProvider): number | undefined => {
  try {
    return sandbox.podDiskGb()
  } catch {
    return undefined
  }
}

export const recordSandboxRunOpen = async (args: {
  sessionId: string
  vcpus: number
  memoryGb?: number | undefined
  sandbox: SandboxProvider
  target: SandboxTarget
  diskGb?: number | undefined
}): Promise<void> => {
  const size = sandboxPodSizeOf({
    vcpus: args.vcpus,
    ...(args.memoryGb === undefined ? {} : { memoryGb: args.memoryGb }),
    diskGb: args.diskGb ?? diskGbOf(args.sandbox),
  })
  const sandboxInstanceId = await instanceIdOf({ sandbox: args.sandbox, target: args.target })
  try {
    await sandboxRuns.open({
      sessionId: args.sessionId,
      provider: ESandboxCostProvider.Agent37,
      ...size,
      at: Date.now(),
      ...(sandboxInstanceId === undefined ? {} : { sandboxInstanceId }),
    })
  } catch {
    return
  }
}

export const recordSandboxRunClose = async (args: {
  sessionId: string
  at?: number | undefined
}): Promise<void> => {
  try {
    await sandboxRuns.close({
      sessionId: args.sessionId,
      at: args.at ?? Date.now(),
    })
  } catch {
    return
  }
}

export const recordSandboxRunCloseForInstance = async (args: {
  sandboxInstanceId: string
  at: number
}): Promise<void> => {
  const session = await db.orm.public.Session.first({ sandboxInstanceId: args.sandboxInstanceId })
  if (session === undefined || session === null) return
  try {
    await sandboxRuns.close({ sessionId: session.id, at: args.at })
  } catch {
    return
  }
}

export const reopenDiskGbOf = (args: {
  latestDiskGb: number
  desiredDiskGb: number | null | undefined
  resizeError: string | null | undefined
}): number => {
  if (args.resizeError !== null && args.resizeError !== undefined) return args.latestDiskGb
  return args.desiredDiskGb ?? args.latestDiskGb
}

export const recordSandboxRunReopenForInstance = async (args: {
  sandboxInstanceId: string
  at: number
}): Promise<void> => {
  const session = await db.orm.public.Session.first({ sandboxInstanceId: args.sandboxInstanceId })
  if (session === undefined || session === null) return
  try {
    if ((await sandboxRunStore.openRunOf(session.id)) !== undefined) return
    const latest = (await sandboxRunStore.runsForInstance(args.sandboxInstanceId)).at(-1)
    if (latest === undefined) return
    await sandboxRuns.open({
      sessionId: session.id,
      provider: latest.provider,
      vcpus: latest.vcpus,
      memoryGb: latest.memoryGb,
      diskGb: reopenDiskGbOf({
        latestDiskGb: latest.diskGb,
        desiredDiskGb: session.podDesiredDiskGb,
        resizeError: session.podResizeError,
      }),
      sandboxInstanceId: latest.sandboxInstanceId,
      at: args.at,
    })
  } catch {
    return
  }
}

export const recordSandboxRunMeterMany = async (args: {
  instances: readonly { sandboxInstanceId: string; computeMicros: number }[]
  from: number
  to: number
}): Promise<number> => {
  try {
    return await sandboxRuns.meterMany(args)
  } catch {
    return 0
  }
}

export const sandboxComputeFor = async (args: {
  sessionId: string
  at?: number | undefined
}): Promise<SandboxCompute> => {
  try {
    return await sandboxRuns.compute({
      sessionId: args.sessionId,
      at: args.at ?? Date.now(),
    })
  } catch {
    return { costUsd: null, running: false, tick: null }
  }
}
