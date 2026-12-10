import type {
  RetiredSandboxListing,
  SandboxCredentials,
  SandboxProvider,
} from '../sandbox/sandbox-provider'
import { ARCHIVED_SANDBOX_GRACE_MS } from './archived-sandbox-grace'

export type RetiredPlan = { sleep: string[]; remove: string[] }

export type PodSweepCounts = {
  scanned: number
  stopped: number
  deleted: number
  kept: number
  failed: number
}

export type LinkedInstanceIds = (args: {
  instanceIds: readonly string[]
}) => Promise<ReadonlySet<string>>

export function planRetiredInstances(args: {
  instances: readonly RetiredSandboxListing[]
  now: Date
  graceMs?: number | undefined
}): RetiredPlan {
  const cutoff = args.now.getTime() - (args.graceMs ?? ARCHIVED_SANDBOX_GRACE_MS)
  const sleep: string[] = []
  const remove: string[] = []
  for (const instance of args.instances) {
    const pastRetireGrace = instance.retiredAt === undefined || instance.retiredAt < cutoff
    if (!pastRetireGrace) continue
    if (instance.running) sleep.push(instance.instanceId)
    else remove.push(instance.instanceId)
  }
  return { sleep, remove }
}

const stillLinkedOf = async (args: {
  listings: readonly RetiredSandboxListing[]
  linkedInstanceIds: LinkedInstanceIds | undefined
  label: string
  log: (line: string) => void
  summary: PodSweepCounts
}): Promise<ReadonlySet<string>> => {
  if (args.linkedInstanceIds === undefined || args.listings.length === 0) return new Set()
  try {
    return await args.linkedInstanceIds({
      instanceIds: args.listings.map((instance) => instance.instanceId),
    })
  } catch (failure) {
    args.summary.failed += 1
    args.log(
      `${args.label}: could not check whether retired instances are still linked: ${String(failure)}`,
    )
    return new Set(args.listings.map((instance) => instance.instanceId))
  }
}

const actOnInstances = async (args: {
  instanceIds: readonly string[]
  act: (instanceId: string) => Promise<void>
  count: () => void
  label: string
  log: (line: string) => void
  summary: PodSweepCounts
}): Promise<void> => {
  for (const instanceId of args.instanceIds) {
    try {
      await args.act(instanceId)
      args.count()
    } catch (failure) {
      args.summary.failed += 1
      args.log(`${args.label}: retired instance ${instanceId}: ${String(failure)}`)
    }
  }
}

export async function sweepRetiredInstances(args: {
  sandbox: SandboxProvider
  credentials: SandboxCredentials
  label: string
  now: Date
  graceMs?: number | undefined
  dryRun: boolean
  log: (line: string) => void
  linkedInstanceIds?: LinkedInstanceIds | undefined
  summary: PodSweepCounts
}): Promise<void> {
  let listings: readonly RetiredSandboxListing[]
  try {
    listings = await args.sandbox.listRetired({ credentials: args.credentials })
  } catch (failure) {
    args.summary.failed += 1
    args.log(`${args.label}: could not list its retired pods: ${String(failure)}`)
    return
  }
  args.summary.scanned += listings.length
  const stillLinked = await stillLinkedOf({
    listings,
    linkedInstanceIds: args.linkedInstanceIds,
    label: args.label,
    log: args.log,
    summary: args.summary,
  })
  const sweepable = listings.filter((instance) => !stillLinked.has(instance.instanceId))
  args.summary.kept += listings.length - sweepable.length
  const plan = planRetiredInstances({ instances: sweepable, now: args.now, graceMs: args.graceMs })
  args.summary.kept += sweepable.length - plan.sleep.length - plan.remove.length
  args.log(
    `${args.label}: ${listings.length} retired pods, ${plan.remove.length} to delete, ${plan.sleep.length} to sleep${args.dryRun ? ' (dry run)' : ''}`,
  )
  if (args.dryRun) return
  await actOnInstances({
    instanceIds: plan.sleep,
    act: (instanceId) => args.sandbox.sleepRetired({ credentials: args.credentials, instanceId }),
    count: () => {
      args.summary.stopped += 1
    },
    label: args.label,
    log: args.log,
    summary: args.summary,
  })
  await actOnInstances({
    instanceIds: plan.remove,
    act: (instanceId) => args.sandbox.deleteRetired({ credentials: args.credentials, instanceId }),
    count: () => {
      args.summary.deleted += 1
    },
    label: args.label,
    log: args.log,
    summary: args.summary,
  })
}
