import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { z } from 'zod'

import { readText, startTimeOf } from './identity'
import { keeperDirOf } from './protocol'

const rosterSchema = z.object({
  boot: z.string(),
  processes: z.array(
    z.object({ pid: z.number().int().min(2), start: z.string(), box: z.string().nullable() }),
  ),
})

const rosterPathOf = (home: string): string => join(keeperDirOf(home), 'pids.json')

const kernelBoot = (): string => readText('/proc/sys/kernel/random/boot_id')?.trim() ?? ''

export type RunningWork = { pid: number; box: string | null }

export const recordRoster = (args: { home: string; running: readonly RunningWork[] }): void => {
  const processes = args.running.map(({ pid, box }) => ({
    pid,
    box,
    start: startTimeOf(pid) ?? '',
  }))
  const path = rosterPathOf(args.home)
  try {
    mkdirSync(keeperDirOf(args.home), { recursive: true })
    writeFileSync(`${path}.tmp`, JSON.stringify({ boot: kernelBoot(), processes }))
    renameSync(`${path}.tmp`, path)
  } catch (error) {
    console.error(`keeper could not record its processes: ${String(error)}`)
  }
}

const storedRoster = (home: string): z.infer<typeof rosterSchema> | undefined => {
  const text = readText(rosterPathOf(home))
  if (text === undefined) return undefined
  try {
    return rosterSchema.parse(JSON.parse(text))
  } catch {
    return undefined
  }
}

const killBox = (box: string): void => {
  try {
    writeFileSync(join(box, 'cgroup.kill'), '1')
  } catch {}
}

export const reapOrphans = (home: string): void => {
  const roster = storedRoster(home)
  if (roster === undefined || roster.boot !== kernelBoot()) return
  for (const { pid, start, box } of roster.processes) {
    if (box !== null) killBox(box)
    const now = startTimeOf(pid)
    if (now !== undefined && now !== start) continue
    try {
      process.kill(-pid, 'SIGKILL')
    } catch {}
  }
}
