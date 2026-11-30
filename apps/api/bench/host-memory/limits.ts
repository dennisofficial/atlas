import { existsSync, mkdirSync, readFileSync, rmdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const CGROUP_ROOT = '/sys/fs/cgroup'
const PERIOD_US = 100_000
const GIB = 1024 ** 3

export enum ELimit {
  None = 'none',
  Prod = 'prod',
  Starved = 'starved',
}

const UNCONSTRAINED_MEMORY_GUARD_BYTES = 2.6 * GIB

export const limitSpecOf = (limit: ELimit): { cpus: number | undefined; memoryBytes: number } => {
  if (limit === ELimit.Prod) return { cpus: 1, memoryBytes: 2 * GIB }
  if (limit === ELimit.Starved) return { cpus: 0.25, memoryBytes: 2 * GIB }
  return { cpus: undefined, memoryBytes: UNCONSTRAINED_MEMORY_GUARD_BYTES }
}

export type CgroupReading = {
  peakBytes: number
  oomKills: number
  throttledPeriods: number
  throttledMs: number
}

const numberOf = (path: string, key?: string): number => {
  if (!existsSync(path)) return 0
  const text = readFileSync(path, 'utf8')
  if (key === undefined) return Number(text.trim())
  const line = text.split('\n').find((entry) => entry.startsWith(`${key} `))
  return line === undefined ? 0 : Number(line.split(' ')[1])
}

export const cgroupSupported = (): boolean => existsSync(join(CGROUP_ROOT, 'cgroup.controllers'))

export const createCgroup = (args: { limit: ELimit; name: string }): string => {
  const spec = limitSpecOf(args.limit)
  if (!cgroupSupported()) throw new Error('cgroup v2 is not mounted at /sys/fs/cgroup')
  writeFileSync(join(CGROUP_ROOT, 'cgroup.subtree_control'), '+cpu +memory')
  const dir = join(CGROUP_ROOT, args.name)
  mkdirSync(dir, { recursive: true })
  writeFileSync(
    join(dir, 'cpu.max'),
    spec.cpus === undefined
      ? `max ${PERIOD_US}`
      : `${Math.round(spec.cpus * PERIOD_US)} ${PERIOD_US}`,
  )
  writeFileSync(join(dir, 'memory.max'), String(Math.round(spec.memoryBytes)))
  writeFileSync(join(dir, 'memory.swap.max'), '0')
  return dir
}

export const readCgroup = (dir: string): CgroupReading => ({
  peakBytes: numberOf(join(dir, 'memory.peak')),
  oomKills: numberOf(join(dir, 'memory.events'), 'oom_kill'),
  throttledPeriods: numberOf(join(dir, 'cpu.stat'), 'nr_throttled'),
  throttledMs: numberOf(join(dir, 'cpu.stat'), 'throttled_usec') / 1000,
})

export const removeCgroup = (dir: string): void => {
  try {
    writeFileSync(join(dir, 'cgroup.kill'), '1')
    rmdirSync(dir)
  } catch {
    return
  }
}
