import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { markdownUrl } from '../../markdown-url'
import { mdxComponents } from '../../mdx'
import { Reader } from '../../shell'
import { guides, source } from '../../source'

type Props = { params: Promise<{ slug: string[] }> }
export const dynamicParams = false
export function generateStaticParams() {
  return source.generateParams()
}

async function documentFor({ params }: Props) {
  const page = source.getPage((await params).slug)
  if (!page) notFound()
  return page
}
export async function generateMetadata(props: Props): Promise<Metadata> {
  const {
    url,
    data: { title, description },
  } = await documentFor(props)
  return {
    title,
    description,
    alternates: { canonical: url, types: { 'text/markdown': markdownUrl(url) } },
  }
}
export default async function GuidePage(props: Props) {
  const {
    url,
    slugs,
    data: { body: Body, toc },
  } = await documentFor(props)
  const pages = guides.filter((page) => page.url.split('/')[1] === slugs[0])
  return (
    <Reader pages={pages} current={url} toc={toc}>
      <Body components={mdxComponents} />
    </Reader>
  )
}
