import {
  ESandboxCostProvider,
  ESandboxCostSource,
  meteredRunSharesOf,
  roundUsd,
  sandboxComputeOf,
  sandboxRunCostUsd,
  type SandboxCompute,
  type SandboxRunRow,
} from '@dltech/atlas-core'

export type OpenSandboxRunParams = {
  sessionId: string
  userId?: string | undefined
  provider: ESandboxCostProvider
  sandboxInstanceId?: string | null | undefined
  vcpus: number
  memoryGb: number
  diskGb: number
  at: number
}

export type CloseSandboxRunParams = {
  sessionId: string
  at: number
  awakeMs?: number | undefined
}

export type SandboxRunCloseRow = {
  id: string
  endedAt: number
  costUsd: number
  costSource: ESandboxCostSource
  activeCpuMs: number | null
  awakeMs: number | null
}

export type MeterSandboxRunParams = {
  id: string
  costUsd: number
  awakeMs: number
}

export type MeterSandboxRunsParams = {
  sandboxInstanceId: string
  computeMicros: number
  from: number
  to: number
}

export type MeterSandboxRunsManyParams = {
  instances: readonly { sandboxInstanceId: string; computeMicros: number }[]
  from: number
  to: number
}

export type SandboxRunStore = {
  openRunOf(sessionId: string): Promise<SandboxRunRow | undefined>
  insertRun(params: OpenSandboxRunParams & { id: string }): Promise<void>
  closeRun(row: SandboxRunCloseRow): Promise<void>
  meterRun(params: MeterSandboxRunParams): Promise<void>
  runsForSession(sessionId: string): Promise<SandboxRunRow[]>
  runsForInstance(sandboxInstanceId: string): Promise<SandboxRunRow[]>
  runsForInstances(sandboxInstanceIds: readonly string[]): Promise<Map<string, SandboxRunRow[]>>
}

export type SandboxRunRecorder = {
  open(params: OpenSandboxRunParams): Promise<void>
  close(params: CloseSandboxRunParams): Promise<void>
  meter(params: MeterSandboxRunsParams): Promise<number>
  meterMany(params: MeterSandboxRunsManyParams): Promise<number>
  compute(params: { sessionId: string; at: number }): Promise<SandboxCompute>
}

const meterRowsOf = async (args: {
  store: SandboxRunStore
  rows: readonly SandboxRunRow[]
  computeMicros: number
  from: number
  to: number
}): Promise<number> => {
  const shares = meteredRunSharesOf({
    computeMicros: args.computeMicros,
    runs: args.rows,
    windowStart: args.from,
    windowEnd: args.to,
  })
  const byId = new Map(args.rows.map((row) => [row.id, row]))
  for (const share of shares) {
    const row = byId.get(share.id)
    await args.store.meterRun({
      id: share.id,
      costUsd: share.costUsd,
      awakeMs: Math.max(0, Math.round((row?.endedAt ?? args.to) - (row?.startedAt ?? args.to))),
    })
  }
  return shares.length
}

export const sandboxRunRecorderOf = (args: {
  store: SandboxRunStore
  ids: () => string
  now: () => number
}): SandboxRunRecorder => ({
  open: async (params) => {
    const open = await args.store.openRunOf(params.sessionId)
    if (open !== undefined) return
    await args.store.insertRun({ ...params, id: args.ids() })
  },
  close: async (params) => {
    const open = await args.store.openRunOf(params.sessionId)
    if (open === undefined) return
    const { activeCpuMs } = open
    const awakeMs =
      params.awakeMs ??
      (open.provider === ESandboxCostProvider.Agent37 ? params.at - open.startedAt : open.awakeMs)
    const costUsd = sandboxRunCostUsd({
      provider: open.provider,
      vcpus: open.vcpus,
      memoryGb: open.memoryGb,
      diskGb: open.diskGb,
      startedAt: open.startedAt,
      endedAt: params.at,
      ...(activeCpuMs === null ? {} : { activeCpuMs }),
      ...(awakeMs === null ? {} : { awakeMs: Math.round(awakeMs) }),
    })
    await args.store.closeRun({
      id: open.id,
      endedAt: params.at,
      costUsd,
      costSource: activeCpuMs === null ? ESandboxCostSource.Estimate : ESandboxCostSource.Measured,
      activeCpuMs,
      awakeMs: awakeMs === null ? null : Math.round(awakeMs),
    })
  },
  meter: async (params) =>
    meterRowsOf({
      store: args.store,
      rows: await args.store.runsForInstance(params.sandboxInstanceId),
      computeMicros: params.computeMicros,
      from: params.from,
      to: params.to,
    }),
  meterMany: async (params) => {
    const rowsById = await args.store.runsForInstances(
      params.instances.map((instance) => instance.sandboxInstanceId),
    )
    let metered = 0
    for (const instance of params.instances) {
      metered += await meterRowsOf({
        store: args.store,
        rows: rowsById.get(instance.sandboxInstanceId) ?? [],
        computeMicros: instance.computeMicros,
        from: params.from,
        to: params.to,
      })
    }
    return metered
  },
  compute: async (params) =>
    sumCompute({
      rows: await args.store.runsForSession(params.sessionId),
      now: params.at,
    }),
})

export const sumCompute = (args: {
  rows: readonly SandboxRunRow[]
  now: number
}): SandboxCompute => {
  const compute = sandboxComputeOf(args)
  if (compute.costUsd === null) return compute
  return { ...compute, costUsd: roundUsd(compute.costUsd) }
}
