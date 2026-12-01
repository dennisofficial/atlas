import { z } from 'zod'

import type { ToolDeclaration } from './tool'

export const TOOL_SEARCH_NAME = 'tool_search'

export const DEFERRED_TOOLS_SOURCE = 'deferred-tools'

export const MCP_TOOL_PREFIX = 'mcp__'

const MCP_TOOL_SEPARATOR = '__'

const ATLAS_TOOL_GROUP = 'atlas'

const TOOL_SEARCH_LIMIT = 5

export const toolSearchInputSchema = z.strictObject({ query: z.string() })

export type McpToolParts = { server: string; tool: string }

export const mcpPartsOf = (name: string): McpToolParts | undefined => {
  if (!name.startsWith(MCP_TOOL_PREFIX)) return undefined
  const rest = name.slice(MCP_TOOL_PREFIX.length)
  const separator = rest.indexOf(MCP_TOOL_SEPARATOR)
  if (separator <= 0) return undefined
  const tool = rest.slice(separator + MCP_TOOL_SEPARATOR.length)
  return tool === '' ? undefined : { server: rest.slice(0, separator), tool }
}

export const isDeferredDeclaration = (declaration: Pick<ToolDeclaration, 'deferred'>): boolean =>
  declaration.deferred === true

export const deferredDeclarationsOf = (
  declarations: readonly ToolDeclaration[],
): readonly ToolDeclaration[] => declarations.filter(isDeferredDeclaration)

export const modelFacingDeclarationsOf = (
  declarations: readonly ToolDeclaration[],
): readonly ToolDeclaration[] =>
  declarations.filter((declaration) => !isDeferredDeclaration(declaration))

export const toolNamesByServerOf = (
  declarations: readonly ToolDeclaration[],
): ReadonlyMap<string, readonly string[]> => {
  const groups = new Map<string, string[]>()
  for (const declaration of deferredDeclarationsOf(declarations)) {
    const server = mcpPartsOf(declaration.name)?.server ?? ATLAS_TOOL_GROUP
    const names = groups.get(server) ?? []
    names.push(declaration.name)
    groups.set(server, names)
  }
  return groups
}

const byCodeUnit = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0

export const serverListingTextOf = (groups: ReadonlyMap<string, readonly string[]>): string =>
  [...groups]
    .sort(([left], [right]) => byCodeUnit(left, right))
    .map(([server, names]) => `${server}: ${[...names].sort(byCodeUnit).join(', ')}`)
    .join('\n')

export const deferredListingTextOf = (declarations: readonly ToolDeclaration[]): string =>
  serverListingTextOf(toolNamesByServerOf(declarations))

const wordsOf = (query: string): readonly string[] =>
  query
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word !== '')

const matchesQuery = (args: {
  declaration: ToolDeclaration
  words: readonly string[]
}): boolean => {
  const haystack = `${args.declaration.name} ${args.declaration.description}`.toLowerCase()
  return args.words.every((word) => haystack.includes(word))
}

const normalizedToolTextOf = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ')
    .trim()

const localToolNameOf = (name: string): string => mcpPartsOf(name)?.tool ?? name

const FULL_NAME_EXACT = 3

const LOCAL_NAME_EXACT = 2

type RankedMatch = {
  declaration: ToolDeclaration
  nameRank: number
  wordsInName: number
  position: number
}

const nameRankOf = (args: { declaration: ToolDeclaration; normalizedQuery: string }): number => {
  if (normalizedToolTextOf(args.declaration.name) === args.normalizedQuery) return FULL_NAME_EXACT
  const localName = normalizedToolTextOf(localToolNameOf(args.declaration.name))
  return localName === args.normalizedQuery ? LOCAL_NAME_EXACT : 0
}

const wordsInNameOf = (args: {
  declaration: ToolDeclaration
  words: readonly string[]
}): number => {
  const localName = localToolNameOf(args.declaration.name).toLowerCase()
  return args.words.filter((word) => localName.includes(word)).length
}

const byRelevance = (left: RankedMatch, right: RankedMatch): number =>
  right.nameRank - left.nameRank ||
  right.wordsInName - left.wordsInName ||
  left.position - right.position

const rankedMatchesOf = (args: {
  declarations: readonly ToolDeclaration[]
  query: string
  words: readonly string[]
}): readonly ToolDeclaration[] => {
  const normalizedQuery = normalizedToolTextOf(args.query)
  return args.declarations
    .map((declaration, position) => ({
      declaration,
      nameRank: nameRankOf({ declaration, normalizedQuery }),
      wordsInName: wordsInNameOf({ declaration, words: args.words }),
      position,
    }))
    .sort(byRelevance)
    .map((entry) => entry.declaration)
}

const renderMatch = (declaration: ToolDeclaration): string =>
  [declaration.name, declaration.description].join('\n')

const NO_DEFERRED_TOOLS = 'no deferred tools are in this session'

export type ToolSearchAnswer = { text: string; discoveredTools: readonly string[] }

export const toolSearchAnswerOf = (args: {
  declarations: readonly ToolDeclaration[]
  query: string
}): ToolSearchAnswer => {
  const deferred = deferredDeclarationsOf(args.declarations)
  if (deferred.length === 0) return { text: `${NO_DEFERRED_TOOLS}.`, discoveredTools: [] }

  const words = wordsOf(args.query)
  const matches =
    words.length === 0 ? [] : deferred.filter((declaration) => matchesQuery({ declaration, words }))

  if (matches.length === 0) {
    const missed =
      words.length === 0
        ? ''
        : `No deferred tool matched "${args.query}". Every deferred tool, by server:\n`
    return { text: `${missed}${deferredListingTextOf(deferred)}`, discoveredTools: [] }
  }

  const shown = rankedMatchesOf({ declarations: matches, query: args.query, words }).slice(
    0,
    TOOL_SEARCH_LIMIT,
  )
  const noun = shown.length === 1 ? 'tool' : 'tools'
  const header =
    matches.length > shown.length
      ? `${matches.length} deferred tools matched; the first ${shown.length} are callable on your next step:`
      : `${matches.length} deferred ${noun} matched; callable on your next step:`
  return {
    text: [header, ...shown.map(renderMatch)].join('\n\n'),
    discoveredTools: shown.map((declaration) => declaration.name),
  }
}

export const toolSearchTextOf = (args: {
  declarations: readonly ToolDeclaration[]
  query: string
}): string => toolSearchAnswerOf(args).text

const selectedDeclarationsOf = (args: {
  declarations: readonly ToolDeclaration[]
  selected: readonly string[]
}): readonly ToolDeclaration[] => {
  if (args.selected.length === 0) return []
  const deferred = new Map(
    deferredDeclarationsOf(args.declarations).map(
      (declaration) => [declaration.name, declaration] as const,
    ),
  )
  const seen = new Set<string>()
  const chosen: ToolDeclaration[] = []
  for (const name of args.selected) {
    const declaration = deferred.get(name)
    if (declaration === undefined || seen.has(name)) continue
    seen.add(name)
    chosen.push(declaration)
  }
  return chosen
}

export const activeDeclarationsOf = (args: {
  declarations: readonly ToolDeclaration[]
  selected: readonly string[]
}): readonly ToolDeclaration[] => [
  ...modelFacingDeclarationsOf(args.declarations),
  ...selectedDeclarationsOf(args),
]
