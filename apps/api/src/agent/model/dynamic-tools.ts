import {
  toolJsonSchemaOf,
  type JsonValue,
  type ProviderPrompt,
  type ToolDeclaration,
  type ToolMessage,
  type ToolResultOutput,
  type ToolResultPart,
} from '@dltech/atlas-core'

import { OPENAI_PROVIDER_ID } from './provider-ids'
import { withoutVacuousPropertyNames } from './vacuous-property-names'

export type DiscoveredToolPrompt = {
  prompt: ProviderPrompt
  omittedTools: ReadonlySet<string>
}

type LoadedToolDefinition = {
  type: 'function'
  name: string
  description: string
  parameters: JsonValue
}

const NO_OMISSIONS: ReadonlySet<string> = new Set()

const reportedFailure = (output: ToolResultOutput): boolean =>
  output.type === 'error-text' || output.type === 'error-json'

const definitionOf = (declaration: ToolDeclaration): LoadedToolDefinition => ({
  type: 'function',
  name: declaration.name,
  description: declaration.description,
  parameters: withoutVacuousPropertyNames(toolJsonSchemaOf(declaration)) as JsonValue,
})

const listedAdditionalTools = (part: ToolResultPart): readonly JsonValue[] => {
  const listed = part.providerOptions?.[OPENAI_PROVIDER_ID]?.['additionalTools']
  return Array.isArray(listed) ? listed : []
}

const isRecord = (entry: JsonValue): entry is { [key: string]: JsonValue } =>
  typeof entry === 'object' && entry !== null && !Array.isArray(entry)

const nameOfEntry = (entry: JsonValue): string | undefined => {
  if (!isRecord(entry)) return undefined
  const name = entry['name']
  return typeof name === 'string' ? name : undefined
}

const withAdditionalTools = (args: {
  part: ToolResultPart
  entries: readonly JsonValue[]
}): ToolResultPart => {
  const openai = { ...args.part.providerOptions?.[OPENAI_PROVIDER_ID] }
  if (args.entries.length === 0) delete openai['additionalTools']
  else openai['additionalTools'] = [...args.entries]

  const providerOptions = { ...args.part.providerOptions }
  if (Object.keys(openai).length === 0) delete providerOptions[OPENAI_PROVIDER_ID]
  else providerOptions[OPENAI_PROVIDER_ID] = openai

  return { ...args.part, providerOptions }
}

const withLoadedResults = (args: {
  message: ToolMessage
  deferred: ReadonlyMap<string, ToolDeclaration>
  loaded: Set<string>
  omitted: Set<string>
}): ToolMessage => {
  const content = args.message.content.map((part) => {
    if (reportedFailure(part.output)) return part

    const existing = listedAdditionalTools(part)
    const kept: JsonValue[] = []
    for (const entry of existing) {
      const name = nameOfEntry(entry)
      const declaration = name === undefined ? undefined : args.deferred.get(name)
      if (name === undefined || declaration === undefined) {
        kept.push(entry)
        continue
      }
      if (args.loaded.has(name)) continue
      args.loaded.add(name)
      args.omitted.add(name)
      kept.push(entry)
    }

    const added: JsonValue[] = []
    for (const name of part.discoveredTools ?? []) {
      const declaration = args.deferred.get(name)
      if (declaration === undefined || args.loaded.has(name)) continue
      args.loaded.add(name)
      args.omitted.add(name)
      added.push(definitionOf(declaration))
    }

    if (kept.length === existing.length && added.length === 0) return part
    return withAdditionalTools({ part, entries: [...kept, ...added] })
  })

  return content.every((part, index) => part === args.message.content[index])
    ? args.message
    : { ...args.message, content }
}

export const withDiscoveredTools = (args: {
  prompt: ProviderPrompt
  tools: readonly ToolDeclaration[]
}): DiscoveredToolPrompt => {
  const unchanged = { prompt: args.prompt, omittedTools: NO_OMISSIONS }
  if (args.prompt.provider.id !== OPENAI_PROVIDER_ID) return unchanged

  const deferred = new Map(
    args.tools.flatMap((declaration) =>
      declaration.deferred === true ? [[declaration.name, declaration] as const] : [],
    ),
  )
  if (deferred.size === 0) return unchanged

  const loaded = new Set<string>()
  const omitted = new Set<string>()
  const messages = args.prompt.messages.map((message) =>
    message.role === 'tool' ? withLoadedResults({ message, deferred, loaded, omitted }) : message,
  )
  const untouched = messages.every((message, index) => message === args.prompt.messages[index])

  return {
    prompt: untouched ? args.prompt : { ...args.prompt, messages },
    omittedTools: omitted,
  }
}
