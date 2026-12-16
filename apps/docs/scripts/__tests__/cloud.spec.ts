import { expect, test } from 'bun:test'
import { join } from 'node:path'
import { navigation, pagesOf } from '../../src/navigation'
import { createLexicalIndex } from '../../src/search/lexical'
import { cloudGuide } from '../content'

const cloud = join(import.meta.dir, '../../content/cloud')
const readGuide = (slug: string) => Bun.file(join(cloud, `${slug}.mdx`)).text()

const guides = await Promise.all(
  pagesOf(navigation.cloud).map(async ({ slug }) => {
    const { title, task, description, keywords } = cloudGuide(await readGuide(slug))
    return {
      url: slug === 'index' ? '/cloud' : `/cloud/${slug}`,
      product: 'Atlas Cloud',
      title,
      excerpt: description,
      keywords: [task, ...keywords],
      task,
    }
  }),
)

test('each Cloud guide has a distinct task in the directory', () => {
  expect(new Set(guides.map((guide) => guide.task)).size).toBe(guides.length)
})

test('Cloud feature names lead to the guide rather than a related recipe', () => {
  const index = createLexicalIndex({ entries: guides })
  for (const [query, slug] of Object.entries({
    grants: 'grants',
    sandbox: 'sandboxes',
    skill: 'skills',
    preview: 'previews',
    MCP: 'mcp',
    'custom agents': 'custom-agents',
    cookbook: 'cookbook',
  }))
    expect(index.search(query)[0]?.url, query).toBe(`/cloud/${slug}`)
})

test('the Cloud cookbook links to every recipe in the exported Markdown', async () => {
  const { markdown } = cloudGuide(await readGuide('cookbook'))
  const group = navigation.cloud
    .flatMap(({ groups }) => groups)
    .find(({ pages }) => pages.some(({ slug }) => slug === 'cookbook'))
  if (!group || group.pages.length < 2) throw new Error('Missing Cloud recipes')
  for (const { slug } of group.pages) {
    if (slug !== 'cookbook') expect(markdown).toContain(`](https://docs.byatlas.io/cloud/${slug})`)
  }
})
