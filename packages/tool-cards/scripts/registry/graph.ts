import { join } from 'node:path'

import { HIGHLIGHTER_ITEM, items, owned, repoRoot, SDK_FLOOR, type ItemDef } from './sources'
import { packageNameOf, resolveSpecifier } from './resolve'
import { importSpecifiers, rewriteImports, withUseClient } from './rewrite'
import { componentCssVars, fullCssVars, type CssVars } from './theme'

export type ShippedFile = {
  source: string
  path: string
  target: string
  type: 'registry:ui' | 'registry:lib'
  content: string
}

export type BuiltItem = {
  name: string
  type: 'registry:ui' | 'registry:theme'
  title: string
  description: string
  dependencies: string[]
  registryDependencies: string[]
  files: ShippedFile[]
  cssVars: CssVars
}

export type BuildResult = {
  items: BuiltItem[]
  sources: Map<string, string>
}

const TARGET_PREFIXES = [
  ['components/', '@components/'],
  ['lib/', '@lib/'],
] as const

export const targetOf = (path: string): string => {
  const prefix = TARGET_PREFIXES.find(([project]) => path.startsWith(project))
  if (prefix === undefined) throw new Error(`No target alias for ${path}`)
  return `${prefix[1]}${path.slice(prefix[0].length)}`
}

type DependencyRanges = Map<string, string>

const readJson = async (path: string): Promise<Record<string, unknown>> =>
  (await Bun.file(path).json()) as Record<string, unknown>

const rangesOf = (record: Record<string, unknown>): DependencyRanges => {
  const ranges: DependencyRanges = new Map()
  for (const key of ['dependencies', 'devDependencies'] as const) {
    const group = record[key]
    if (typeof group !== 'object' || group === null) continue
    for (const [name, range] of Object.entries(group)) {
      if (typeof range === 'string') ranges.set(name, range)
    }
  }
  return ranges
}

async function dependencyRanges(): Promise<DependencyRanges> {
  const ui = rangesOf(await readJson(join(repoRoot, 'packages/ui/package.json')))
  const cards = rangesOf(await readJson(join(repoRoot, 'packages/tool-cards/package.json')))
  return new Map([...ui, ...cards])
}

const aliasOf = (target: string): string => {
  const withoutExtension = target.replace(/\.(tsx|ts)$/, '')
  if (withoutExtension.startsWith('components/')) return `@/${withoutExtension}`
  return `@/${withoutExtension}`
}

const atlasReplacement = (args: {
  ownerTarget: string
  fromTarget: string
  sameItem: boolean
}): string => {
  const relative = args.fromTarget.replace(/\/[^/]+$/, '')
  const current = args.ownerTarget.replace(/\/[^/]+$/, '')
  if (args.sameItem && relative === current) {
    return `./${args.fromTarget
      .split('/')
      .pop()
      ?.replace(/\.(tsx|ts)$/, '')}`
  }
  return aliasOf(args.fromTarget)
}

async function buildItem(args: {
  def: ItemDef
  baseUrl: string
  stockBaseUrl: string | undefined
  ranges: DependencyRanges
}): Promise<BuiltItem> {
  const shipped = new Map<string, ShippedFile>()
  const visited = new Set<string>()
  const registryDependencies = new Set<string>()
  const dependencies = new Set<string>()

  const stockDependency = (name: string): string =>
    args.stockBaseUrl === undefined ? name : `${args.stockBaseUrl}/${name}.json`

  const addAtlasDependency = (item: string): void => {
    if (item === args.def.name) return
    registryDependencies.add(`${args.baseUrl}/r/${item}.json`)
  }

  const walk = async (path: string): Promise<void> => {
    if (visited.has(path)) return
    visited.add(path)
    const owner = owned.get(path)
    if (owner === undefined) throw new Error(`Atlas source is not owned: ${path}`)
    if (owner.item !== args.def.name) {
      addAtlasDependency(owner.item)
      return
    }
    const content = await Bun.file(path).text()
    const replacements = new Map<string, string>()
    for (const specifier of importSpecifiers({ content, filename: path })) {
      const resolved = resolveSpecifier({ fromFile: path, specifier })
      if (resolved.kind === 'atlas') {
        if (resolved.owner.item !== args.def.name) {
          addAtlasDependency(resolved.owner.item)
        } else {
          await walk(resolved.path)
        }
        replacements.set(
          specifier,
          atlasReplacement({
            ownerTarget: owner.target,
            fromTarget: resolved.owner.target,
            sameItem: resolved.owner.item === args.def.name,
          }),
        )
        continue
      }
      if (resolved.kind === 'stock') {
        registryDependencies.add(stockDependency(resolved.name))
        replacements.set(specifier, `@/components/ui/${resolved.name}`)
        continue
      }
      if (resolved.kind === 'utils') {
        replacements.set(specifier, '@/lib/utils')
        continue
      }
      if (resolved.kind === 'highlighter') {
        registryDependencies.add(stockDependency(HIGHLIGHTER_ITEM))
        replacements.set(specifier, resolved.specifier)
        continue
      }
      if (resolved.kind === 'sdk') {
        dependencies.add(`@byatlas/agent-sdk@^${SDK_FLOOR}`)
        replacements.set(specifier, resolved.specifier)
        continue
      }
      const name = packageNameOf(specifier)
      if (name !== 'react' && name !== 'react-dom') {
        const range = args.ranges.get(name)
        if (range === undefined) throw new Error(`No version range for ${name}`)
        dependencies.add(`${name}@${range}`)
      }
    }
    const rewritten = withUseClient({
      content: rewriteImports({ content, filename: path, replacements }),
      filename: path,
    })
    shipped.set(owner.target, {
      source: path,
      path: owner.target,
      target: targetOf(owner.target),
      type: owner.type,
      content: rewritten,
    })
  }

  for (const entry of args.def.entries) await walk(entry)

  return {
    name: args.def.name,
    type: 'registry:ui',
    title: args.def.title,
    description: args.def.description,
    dependencies: [...dependencies].sort(),
    registryDependencies: [...registryDependencies].sort(),
    files: [...shipped.values()].sort((left, right) => left.path.localeCompare(right.path)),
    cssVars: componentCssVars,
  }
}

export function themeItem(baseUrl: string): BuiltItem {
  return {
    name: 'atlas-theme',
    type: 'registry:theme',
    title: 'Atlas theme',
    description: 'The soft graphite palette, including the diff and syntax colours.',
    dependencies: [],
    registryDependencies: [],
    files: [],
    cssVars: fullCssVars,
  }
}

export async function buildItems(args: {
  baseUrl: string
  stockBaseUrl?: string | undefined
}): Promise<BuildResult> {
  const ranges = await dependencyRanges()
  const built: BuiltItem[] = []
  const sources = new Map<string, string>()
  for (const def of items) {
    const item = await buildItem({
      def,
      baseUrl: args.baseUrl,
      stockBaseUrl: args.stockBaseUrl,
      ranges,
    })
    for (const file of item.files) sources.set(file.path, file.source)
    built.push(item)
  }
  built.push(themeItem(args.baseUrl))
  return { items: built, sources }
}
