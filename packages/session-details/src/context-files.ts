import type { RecordEvent } from '@dltech/atlas-core'

export type ContextChange = { seq: number; paths: readonly string[] }

export type ContextTreeEntry = { name: string; isDirectory: boolean; changed?: boolean }

export const contextTreeOf = (args: {
  files: readonly { path: string }[]
  directory: string
}): ContextTreeEntry[] => {
  const prefix = args.directory === '' ? '' : `${args.directory}/`
  const entries = new Map<string, ContextTreeEntry>()
  for (const file of args.files) {
    if (!file.path.startsWith(prefix)) continue
    const rest = file.path.slice(prefix.length)
    if (rest === '') continue
    const slash = rest.indexOf('/')
    const name = slash === -1 ? rest : rest.slice(0, slash)
    const isDirectory = slash !== -1
    const held = entries.get(name)
    if (held === undefined || (!held.isDirectory && isDirectory)) {
      entries.set(name, { name, isDirectory })
    }
  }
  return [...entries.values()].sort((left, right) =>
    left.isDirectory === right.isDirectory
      ? left.name.localeCompare(right.name)
      : left.isDirectory
        ? -1
        : 1,
  )
}

export const contextChangesOf = (events: readonly RecordEvent[]): ContextChange | undefined => {
  let seq = 0
  const paths = new Set<string>()
  for (const event of events) {
    if (event.type !== 'context-changed') continue
    if (event.seq > seq) seq = event.seq
    for (const path of event.paths) paths.add(path)
  }
  return seq === 0 ? undefined : { seq, paths: [...paths] }
}
