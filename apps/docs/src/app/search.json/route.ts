import { guides, source } from '../../source'
import type { SearchEntry } from '../../search/types'

export const dynamic = 'force-static'
export function GET() {
  const entries = guides.flatMap(
    ({ url, title, description, product, keywords, task }): SearchEntry[] => {
      const page = source.getPage(url.split('/').filter(Boolean))
      if (!page) throw new Error(`Missing page: ${url}`)
      const { headings, contents } = page.data.structuredData
      const sections = Map.groupBy(contents, (paragraph) => paragraph.heading)
      return [
        {
          url,
          title,
          product,
          keywords: task ? [task, ...keywords] : keywords,
          excerpt: description,
        },
        ...headings.map(({ id, content }) => {
          const rows = sections.get(id) ?? []
          const body = rows
            .filter((row) => !row.table)
            .map((row) => row.content)
            .join(' ')
          const excerpt = body.replaceAll(/[`*|]/g, '').replaceAll(/\s+/g, ' ').trim().slice(0, 180)
          const aliases =
            id === 'pause-stop-or-check-a-thread'
              ? ['agent.pause()', 'agent.stop()', 'agent.status()']
              : []
          return {
            url: `${url}#${id}`,
            product,
            title: content,
            excerpt: excerpt || description,
            keywords: [title, ...aliases],
          }
        }),
      ]
    },
  )
  return Response.json(entries)
}
