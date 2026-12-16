import { loader } from 'fumadocs-core/source'
import { defineDocs } from 'fumadocs-mdx/macro'
import { z } from 'zod'
import { navigation, pagesOf } from './navigation'
import { CLOUD_PRODUCT, SDK_PRODUCT } from './shell/products'

const collection = defineDocs({
  dir: 'generated',
  docs: {
    async: false,
    schema: z.object({
      title: z.string().min(1),
      description: z.string().min(1),
      task: z.string().optional(),
      keywords: z.array(z.string()).default([]),
    }),
  },
})
export const source = loader(collection.toFumadocsSource(), { baseUrl: '/' })

function sectionsFor(root: keyof typeof navigation) {
  const product = root === 'cloud' ? CLOUD_PRODUCT : SDK_PRODUCT
  return navigation[root].map((section) => ({
    ...section,
    groups: section.groups.map(({ topic, pages }) => ({
      topic,
      pages: pages.map(({ slug, label }) => {
        const page = source.getPage(slug === 'index' ? [root] : [root, slug])
        if (!page) throw new Error(`Unknown page ${root}/${slug}`)
        const { title, description, task, keywords } = page.data
        return { url: page.url, title, label, description, task, keywords, product }
      }),
    })),
  }))
}

export const sections = { cloud: sectionsFor('cloud'), sdk: sectionsFor('sdk') }
export const guides = Object.values(sections).flatMap((product) => pagesOf(product))
