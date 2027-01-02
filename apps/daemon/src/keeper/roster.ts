import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { z } from 'zod'

import { readText, startTimeOf } from './identity'
import { keeperDirOf } from './protocol'

const rosterSchema = z.object({
  boot: z.string(),
  processes: z.array(z.object({ pid: z.number().int().min(2), start: z.string() })),
})

const rosterPathOf = (home: string): string => join(keeperDirOf(home), 'pids.json')

const kernelBoot = (): string => readText('/proc/sys/kernel/random/boot_id')?.trim() ?? ''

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
