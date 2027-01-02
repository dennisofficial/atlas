import { readFileSync, writeFileSync } from 'node:fs'

import { z } from 'zod'

import { keeperPidPathOf } from './protocol'

const identitySchema = z.object({ pid: z.number().int().min(2), start: z.string() })

export const readText = (path: string): string | undefined => {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return undefined
  }
}

// field 22 of /proc/<pid>/stat is the start time, and the command name before it may hold spaces:
// https://man7.org/linux/man-pages/man5/proc_pid_stat.5.html
export const startTimeOf = (pid: number): string | undefined => {
  const stat = readText(`/proc/${pid}/stat`)
  return stat?.slice(stat.lastIndexOf(')') + 2).split(' ')[19]
}

export const recordKeeperIdentity = (home: string): void => {
  const identity = { pid: process.pid, start: startTimeOf(process.pid) ?? '' }
  try {
    writeFileSync(keeperPidPathOf(home), JSON.stringify(identity), { mode: 0o600 })
  } catch (error) {
    console.error(`keeper could not record its pid: ${String(error)}`)
  }
}

const identityOf = (home: string): z.infer<typeof identitySchema> | undefined => {
  try {
    return identitySchema.parse(JSON.parse(readText(keeperPidPathOf(home)) ?? ''))
  } catch {
    return undefined
  }
}

export const killKeeper = (home: string): boolean => {
  const identity = identityOf(home)
  if (identity === undefined || startTimeOf(identity.pid) !== identity.start) return false
  try {
    process.kill(identity.pid, 'SIGKILL')
    return true
  } catch {
    return false
  }
}
