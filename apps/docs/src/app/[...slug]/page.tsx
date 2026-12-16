import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { markdownUrl } from '../../markdown-url'
import { mdxComponents } from '../../mdx'
import { Reader } from '../../shell'
import { socialMetadata } from '../../social'
import { sections, source } from '../../source'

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
    ...socialMetadata({ url, title, description }),
    alternates: { canonical: url, types: { 'text/markdown': markdownUrl(url) } },
  }
}
export default async function GuidePage(props: Props) {
  const {
    url,
    slugs,
    data: { body: Body, toc },
  } = await documentFor(props)
  const root = slugs[0]
  if (root !== 'cloud' && root !== 'sdk') notFound()
  return (
    <Reader sections={sections[root]} current={url} toc={toc}>
      <Body components={mdxComponents} />
    </Reader>
  )
}
