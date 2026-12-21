import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { registryItemSchema, registrySchema } from 'shadcn/schema'

import { buildItems, type BuiltItem, type BuildResult } from './registry/graph'

export type { BuildResult, BuiltItem } from './registry/graph'

const ITEM_SCHEMA = 'https://ui.shadcn.com/schema/registry-item.json'
const INDEX_SCHEMA = 'https://ui.shadcn.com/schema/registry.json'

type FileEntry = {
  path: string
  type: 'registry:ui' | 'registry:lib'
  target: string
  content?: string
}

const payloadOf = (item: BuiltItem): unknown => {
  const files: FileEntry[] = item.files.map((file) => ({
    path: file.path,
    type: file.type,
    target: file.target,
    content: file.content,
  }))
  return {
    $schema: ITEM_SCHEMA,
    name: item.name,
    type: item.type,
    title: item.title,
    description: item.description,
    ...(item.dependencies.length === 0 ? {} : { dependencies: item.dependencies }),
    ...(item.registryDependencies.length === 0
      ? {}
      : { registryDependencies: item.registryDependencies }),
    ...(files.length === 0 ? {} : { files }),
    cssVars: item.cssVars,
  }
}

const indexEntryOf = (item: BuiltItem) => ({
  name: item.name,
  type: item.type,
  title: item.title,
  description: item.description,
  ...(item.dependencies.length === 0 ? {} : { dependencies: item.dependencies }),
  ...(item.registryDependencies.length === 0
    ? {}
    : { registryDependencies: item.registryDependencies }),
  ...(item.files.length === 0
    ? {}
    : {
        files: item.files.map((file) => ({
          path: file.path,
          type: file.type,
          target: file.target,
        })),
      }),
})

export async function buildRegistry(args: {
  outDir: string
  baseUrl: string
  stockBaseUrl?: string | undefined
}): Promise<BuildResult> {
  const result = await buildItems({ baseUrl: args.baseUrl, stockBaseUrl: args.stockBaseUrl })
  await mkdir(args.outDir, { recursive: true })
  for (const item of result.items) {
    registryItemSchema.parse(payloadOf(item))
    await Bun.write(
      join(args.outDir, `${item.name}.json`),
      `${JSON.stringify(payloadOf(item), null, 2)}\n`,
    )
  }
  const index = {
    $schema: INDEX_SCHEMA,
    name: 'atlas',
    homepage: args.baseUrl,
    items: result.items.map(indexEntryOf),
  }
  registrySchema.parse(index)
  await Bun.write(join(args.outDir, 'registry.json'), `${JSON.stringify(index, null, 2)}\n`)
  return result
}

const argValue = (args: { args: readonly string[]; name: string }): string | undefined => {
  const index = args.args.indexOf(args.name)
  return index === -1 ? undefined : args.args[index + 1]
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  const outDir = argValue({ args, name: '--out' }) ?? join(import.meta.dir, '../dist/registry')
  const baseUrl = argValue({ args, name: '--base-url' }) ?? 'https://docs.byatlas.io'
  const stockBaseUrl = argValue({ args, name: '--stock-base' })
  const result = await buildRegistry({ outDir, baseUrl, stockBaseUrl })
  console.log(`Wrote ${result.items.length} registry items to ${outDir}`)
}
