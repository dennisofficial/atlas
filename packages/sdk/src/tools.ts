import {
  TOOL_SEARCH_NAME,
  activeDeclarationsOf,
  type Event,
  type ToolDeclaration,
  type ToolDefinition,
} from '@dltech/atlas-core'

import { InMemoryToolRegistry, withDiscoveryTools, type ToolRegistry } from '@dltech/atlas-agent'

export const selectedToolNames = (events: readonly Event[]): readonly string[] => {
  const names = new Set<string>()
  for (const event of events) {
    if (event.type !== 'tool-result') continue
    if (event.name !== TOOL_SEARCH_NAME) continue
    if (event.error !== undefined) continue
    for (const name of event.discoveredTools ?? []) names.add(name)
  }
  return [...names]
}

export type Tooling = {
  registry: ToolRegistry
  declarations: () => readonly ToolDeclaration[]
  deferred: boolean
}

export const buildTooling = (args: {
  definitions: readonly ToolDefinition[]
  selected: () => readonly string[]
}): Tooling => {
  const base = new InMemoryToolRegistry(args.definitions)
  const deferred = base.declarations().some((declaration) => declaration.deferred === true)
  const registry = deferred ? withDiscoveryTools(base) : base
  const declarations = (): readonly ToolDeclaration[] =>
    deferred
      ? activeDeclarationsOf({ declarations: registry.declarations(), selected: args.selected() })
      : registry.declarations()
  return { registry, declarations, deferred }
}
