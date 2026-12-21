import { readdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { buildRegistry } from '@dltech/atlas-tool-cards/registry'
import { packDocs } from '../../../packages/sdk/scripts/pack-docs'
import { generateReferencePages } from '../../../packages/sdk/scripts/reference'
import { navigation, pagesOf } from '../src/navigation'
import { markdownUrl } from '../src/markdown-url'
import { sdkLabels } from '../src/sdk-labels'
import { docsOrigin, home } from '../src/social'
import { writePreview } from './preview'
import { cloudGuide, sdkGuide, validateOrder } from './content'

const root = join(import.meta.dir, '..')
const sdk = join(root, '../../packages/sdk')
const dist = join(root, '.sdk')
const packed = await packDocs({
  docs: join(sdk, 'docs'),
  examples: join(sdk, 'examples'),
  dist,
  references: generateReferencePages,
})
const index = ['# Atlas documentation', '> Atlas Cloud and the public Atlas Agent SDK.']
const full: string[] = []
const filesIn = (path: string) =>
  readdirSync(join(root, path))
    .filter((file) => file.endsWith('.mdx'))
    .map((name) => name.slice(0, -4))
const products = {
  cloud: pagesOf(navigation.cloud).map(({ slug }) => slug),
  sdk: pagesOf(navigation.sdk).map(({ slug }) => slug),
}
validateOrder({ pages: products.sdk, files: Object.keys(sdkLabels) })
validateOrder({ pages: products.cloud, files: filesIn('content/cloud') })
validateOrder({
  pages: products.sdk,
  files: packed.docs.map((file) => (file === 'README.md' ? 'index' : file.slice(0, -3))),
})
await writePreview(home)
await buildRegistry({ outDir: join(root, 'public/r'), baseUrl: docsOrigin })
for (const [section, pages] of Object.entries(products)) {
  const lines = [`## ${section === 'cloud' ? 'Atlas Cloud' : 'Agent SDK'}`]
  for (const slug of pages) {
    const file = `${section}/${slug}.mdx`
    const url = slug === 'index' ? section : `${section}/${slug}`
    const name = slug === 'index' ? 'README' : slug
    const { title, description, expanded, markdown } =
      section === 'cloud'
        ? cloudGuide(await Bun.file(join(root, 'content', file)).text())
        : sdkGuide({
            markdown: await Bun.file(join(dist, `docs/${name}.md`)).text(),
            labels: sdkLabels[slug] ?? [],
          })
    await writePreview({ url: `/${url}`, title })
    await Bun.write(join(root, 'generated', file), expanded)
    const raw = markdownUrl(`/${url}`)
    await Bun.write(join(root, 'public', raw), markdown)
    lines.push(`- [${title}](https://docs.byatlas.io${raw}): ${description}`)
    full.push(markdown)
  }
  index.push(lines.join('\n'))
  for (const slug of filesIn(`generated/${section}`)) {
    if (pages.includes(slug)) continue
    unlinkSync(join(root, 'generated', section, `${slug}.mdx`))
    const md = join(root, 'public', section, `${slug}.md`)
    if (await Bun.file(md).exists()) unlinkSync(md)
  }
}
for (const example of packed.examples)
  await Bun.write(join(root, 'public/examples', example), Bun.file(join(dist, 'examples', example)))
await Bun.write(join(root, 'public/sdk.md'), Bun.file(join(dist, 'docs/README.md')))
await Bun.write(join(root, 'public/llms.txt'), `${index.join('\n\n')}\n`)
await Bun.write(join(root, 'public/llms-full.txt'), full.join('\n'))
await Bun.write(
  join(root, 'public/favicon.ico'),
  Bun.file(join(root, '../../assets/brand/favicon.ico')),
)
