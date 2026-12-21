import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

const REGISTRY = 'https://ui.shadcn.com/r'
const here = import.meta.dir
const root = join(here, 'fixtures/registry')

const STYLES = ['base-nova', 'radix-nova'] as const

const STOCK = [
  'button',
  'code-block',
  'collapsible',
  'item',
  'kbd',
  'separator',
  'trace',
  'use-highlighted-code',
] as const

const COLORS = ['neutral'] as const

const writeJson = async (args: { path: string; value: unknown }) => {
  await mkdir(join(args.path, '..'), { recursive: true })
  await Bun.write(args.path, `${JSON.stringify(args.value, null, 2)}\n`)
}

const get = async (url: string): Promise<unknown> => {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${response.status} for ${url}`)
  return response.json()
}

for (const style of STYLES) {
  for (const name of STOCK) {
    const payload = await get(`${REGISTRY}/styles/${style}/${name}.json`)
    await writeJson({ path: join(root, style, `${name}.json`), value: payload })
  }
}

for (const color of COLORS) {
  await writeJson({
    path: join(root, 'colors', `${color}.json`),
    value: await get(`${REGISTRY}/colors/${color}.json`),
  })
}

await writeJson({ path: join(root, 'index.json'), value: await get(`${REGISTRY}/index.json`) })
console.log(`Wrote ${STYLES.length * STOCK.length + COLORS.length + 1} fixture payloads to ${root}`)
