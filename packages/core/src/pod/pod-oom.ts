import { programNameOf } from './program-name'

export enum EOomScope {
  Command = 'command',
  Pod = 'pod',
}

export type OomMemory = {
  commandLimitBytes: number
  podBytes: number
}

const BYTES_PER_GB = 2 ** 30

const tenthsOf = (bytes: number): string => {
  const tenths = Math.round((bytes / BYTES_PER_GB) * 10) / 10
  return Number.isInteger(tenths) ? String(tenths) : tenths.toFixed(1)
}

export const podSizeGbOf = (podBytes: number): number => Math.ceil(podBytes / BYTES_PER_GB - 0.05)

export const memoryLimitPhrase = (memory: OomMemory): string =>
  `commands may use ${tenthsOf(memory.commandLimitBytes)} GB of the pod's ${podSizeGbOf(memory.podBytes)} GB`

export const memoryLimitNote = (memory: OomMemory | undefined): string =>
  memory === undefined ? '' : ` (${memoryLimitPhrase(memory)})`

export const OOM_ADVICE =
  'A retry with no change fails the same way. Reduce its memory use: smaller inputs, streaming or batching, fewer parallel workers.'

export const ONLY_OPERATOR_RAISES_MEMORY =
  'Only the operator can give the pod more memory; do not change the pod size yourself.'

export const outOfMemoryNote = (memory: OomMemory | undefined): string =>
  `The kernel killed it for running out of memory${memoryLimitNote(memory)}. ${OOM_ADVICE} ${ONLY_OPERATOR_RAISES_MEMORY}`

export type PodOomRecord = {
  scope: EOomScope
  command?: string | undefined
  processes: number
  memory: OomMemory
}

const processCount = (processes: number): string =>
  processes === 1 ? '1 process' : `${processes} processes`

const killedOf = (args: { record: PodOomRecord; name: (command: string) => string }): string => {
  const { record } = args
  const victim =
    record.scope === EOomScope.Command && record.command !== undefined
      ? `\`${args.name(record.command)}\``
      : processCount(record.processes)
  return `Pod ran out of memory: the kernel killed ${victim} (${memoryLimitPhrase(record.memory)})`
}

export const podOomLine = (record: PodOomRecord): string =>
  killedOf({ record, name: (command) => command })

export const podOomTitle = (record: PodOomRecord): string =>
  killedOf({ record, name: programNameOf })

export const podOomCommandOf = (record: PodOomRecord): string | undefined =>
  record.scope === EOomScope.Command ? record.command : undefined

export type PodOomKills = readonly [PodOomRecord, ...PodOomRecord[]]

const timesOf = (count: number): string => (count === 1 ? '' : ` ${count} times`)

const listOf = (items: readonly string[]): string => {
  if (items.length < 2) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`
}

const victimsOf = (kills: PodOomKills): string => {
  const programs = new Map<string, number>()
  let processes = 0
  for (const kill of kills) {
    const command = podOomCommandOf(kill)
    if (command === undefined) {
      processes += kill.processes
      continue
    }
    const name = programNameOf(command)
    programs.set(name, (programs.get(name) ?? 0) + 1)
  }
  const named = [...programs].map(([name, count]) => `\`${name}\`${timesOf(count)}`)
  return listOf(processes === 0 ? named : [...named, processCount(processes)])
}

export const podOomGroupTitle = (kills: PodOomKills): string => {
  const [first] = kills
  if (kills.length === 1) return podOomTitle(first)
  const latest = kills.at(-1) ?? first
  return `Pod ran out of memory ${kills.length} times: the kernel killed ${victimsOf(kills)} (${memoryLimitPhrase(latest.memory)})`
}

export const podOomGroupCommandsOf = (kills: PodOomKills): string | undefined => {
  const commands = [...new Set(kills.flatMap((kill) => podOomCommandOf(kill) ?? []))]
  return commands.length === 0 ? undefined : commands.join('\n')
}
