import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { z } from 'zod'

import { keeperDirOf } from './protocol'

const rosterSchema = z.object({
  boot: z.string(),
  processes: z.array(z.object({ pid: z.number().int().min(2), start: z.string() })),
})

const rosterPathOf = (home: string): string => join(keeperDirOf(home), 'pids.json')

const readText = (path: string): string | undefined => {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return undefined
  }
}

const kernelBoot = (): string => readText('/proc/sys/kernel/random/boot_id')?.trim() ?? ''

// field 22 of /proc/<pid>/stat is the start time, and the command name before it may hold spaces:
// https://man7.org/linux/man-pages/man5/proc_pid_stat.5.html
const startTimeOf = (pid: number): string | undefined => {
  const stat = readText(`/proc/${pid}/stat`)
  return stat?.slice(stat.lastIndexOf(')') + 2).split(' ')[19]
}

export const recordRoster = (args: { home: string; pids: readonly number[] }): void => {
  const processes = args.pids.flatMap((pid) => {
    const start = startTimeOf(pid)
    return start === undefined ? [] : [{ pid, start }]
  })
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

export const reapOrphans = (home: string): void => {
  const roster = storedRoster(home)
  if (roster === undefined || roster.boot !== kernelBoot()) return
  for (const { pid, start } of roster.processes) {
    if (startTimeOf(pid) !== start) continue
    try {
      process.kill(-pid, 'SIGKILL')
    } catch {}
  }
}
