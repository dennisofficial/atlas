import type { LoadedMcpEntry, McpRejection, McpSourceRead } from './specs'

export type MergedMcp = {
  servers: readonly LoadedMcpEntry[]
  shadowed: readonly LoadedMcpEntry[]
  rejections: readonly McpRejection[]
}

export const mergeMcpSources = (args: { sources: readonly McpSourceRead[] }): MergedMcp => {
  const winners = new Map<string, LoadedMcpEntry>()
  const shadowed: LoadedMcpEntry[] = []

  for (const source of args.sources) {
    for (const entry of source.entries) {
      const held = winners.get(entry.name)
      if (held !== undefined) shadowed.push(held)
      winners.set(entry.name, entry)
    }
  }

  const servers = [...winners.values()]
    .filter((entry) => entry.disabled !== true)
    .sort((left, right) => left.name.localeCompare(right.name))

  return { servers, shadowed, rejections: args.sources.flatMap((source) => source.rejections) }
}
