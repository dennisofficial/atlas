import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { WORKLOAD_CGROUP_ENV } from '@dltech/atlas-sandbox'

import { ManagedProcess } from '../process/managed'

const NOOP = (): void => {}
const STALE_WINDOW = 400

export const tempRoot = (): string => mkdtempSync(join(tmpdir(), 'atlas-process-box-'))

export const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

export const waitUntil = async (args: {
  check: () => boolean
  timeoutMs?: number
}): Promise<void> => {
  const deadline = Date.now() + (args.timeoutMs ?? 5_000)
  while (Date.now() < deadline) {
    if (args.check()) return
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error('timed out waiting')
}

export const makeWorkGroup = (root: string): string => {
  const workGroup = join(root, 'atlas-work')
  mkdirSync(workGroup, { recursive: true })
  return workGroup
}

export const clearWorkGroupEnv = (): void => {
  delete process.env[WORKLOAD_CGROUP_ENV]
}

export const spawnInBox = (args: { script: string; workGroup: string }): ManagedProcess => {
  process.env[WORKLOAD_CGROUP_ENV] = args.workGroup
  return ManagedProcess.spawn({
    cmd: ['/bin/sh', '-c', args.script],
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', [WORKLOAD_CGROUP_ENV]: args.workGroup },
    onStdout: NOOP,
    onStderr: NOOP,
  })
}

export const boxesOf = (args: { workGroup: string; pid: number }): string[] =>
  readdirSync(args.workGroup)
    .filter((name) => name.startsWith(`w-${args.pid}-`))
    .map((name) => join(args.workGroup, name))

export const waitForBox = async (args: { workGroup: string; pid: number }): Promise<string> => {
  await waitUntil({ check: () => boxesOf(args).length === 1 })
  const [box] = boxesOf(args)
  if (box === undefined) throw new Error('no box')
  return box
}

export const emptyBoxScript = (workGroup: string): string =>
  `b=$(echo ${workGroup}/w-$$-*); rm -f "$b/cgroup.procs" "$b/memory.oom.group"`

export const stageStaleBoxes = (args: {
  workGroup: string
  afterPid: number
  kills: number
  occupied: boolean
}): string[] => {
  const pids = Array.from({ length: STALE_WINDOW }, (_unused, index) => args.afterPid + 1 + index)
  return pids.map((pid) => {
    const box = join(args.workGroup, `w-${pid}`)
    mkdirSync(box, { recursive: true })
    writeFileSync(join(box, 'memory.events'), `oom 1\noom_kill ${args.kills}\n`)
    writeFileSync(join(box, 'cgroup.procs'), args.occupied ? '1\n' : '')
    return box
  })
}
