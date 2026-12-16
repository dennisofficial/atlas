import { loader } from 'fumadocs-core/source'
import { defineDocs } from 'fumadocs-mdx/macro'
import { z } from 'zod'
import cloud from '../content/cloud/meta.json'
import { sdkLabels } from './sdk-labels'
const sdk = { pages: Object.keys(sdkLabels) }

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

export const guides = Object.entries({ cloud, sdk }).flatMap(([section, meta]) =>
  meta.pages.map((slug) => {
    const page = source.getPage(slug === 'index' ? [section] : [section, slug])
    if (!page) throw new Error(`Unknown page ${section}/${slug}`)
    const { title, description, task, keywords } = page.data
    return {
      url: page.url,
      title,
      description,
      task,
      keywords,
      product: section === 'cloud' ? 'Atlas Cloud' : 'Agent SDK',
    }
  }),
)
