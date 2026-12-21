import { describe, expect, test } from 'bun:test'
import { join } from 'node:path'

const root = join(import.meta.dir, '../..')

const NODE_IMPORT = /^(node:|fs$|path$|os$|crypto$|child_process$|stream$|buffer$|util$|events$)/

const nodeImportsOf = async (entry: string): Promise<string[]> => {
  const result = await Bun.build({
    entrypoints: [join(root, entry)],
    target: 'browser',
    format: 'esm',
    external: ['node:*'],
  })
  const outputs = result.outputs.filter((output) => output.path.endsWith('.js'))
  const found = new Set<string>()
  for (const output of outputs) {
    const text = await output.text()
    for (const match of text.matchAll(/^(?:import|export)[^'"\n]*['"]([^'"]+)['"]/gm)) {
      const request = match[1]
      if (request !== undefined && NODE_IMPORT.test(request)) found.add(request)
    }
  }
  return [...found].sort()
}

describe('a client component may import the display helpers', () => {
  test('the tool-parts entry reaches no Node builtin', async () => {
    expect(await nodeImportsOf('src/tool-parts/index.ts')).toEqual([])
  })

  test('the tool-view entry is browser safe too', async () => {
    expect(await nodeImportsOf('src/tool-view/index.ts')).toEqual([])
  })

  test('the tool-view react entry is browser safe too', async () => {
    expect(await nodeImportsOf('src/tool-view/react/index.ts')).toEqual([])
  })

  test('the remote entry stays browser safe too', async () => {
    expect(await nodeImportsOf('src/remote/index.ts')).toEqual([])
  })
})
