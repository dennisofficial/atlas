import type { Metadata } from 'next'

export const docsOrigin = 'https://docs.byatlas.io'
export const home = {
  url: '/',
  title: 'Atlas documentation',
  description:
    'Use Atlas Cloud to run coding tasks or build your own agent with the Atlas Agent SDK.',
}
export const previewSize = { width: 1200, height: 630 }
export const previewPath = (url: string) => `/og${url === '/' ? '/index' : url}.png`

export function socialMetadata({ url, title, description }: typeof home) {
  const siteName = 'Atlas Docs'
  const images = [
    {
      url: `${docsOrigin}${previewPath(url)}`,
      alt: `${title} | ${siteName}`,
      type: 'image/png',
      ...previewSize,
    },
  ]
  return {
    title,
    description,
    openGraph: {
      type: 'website',
      siteName,
      url: `${docsOrigin}${url}`,
      title,
      description,
      images,
    },
    twitter: { card: 'summary_large_image', title, description, images },
  } satisfies Metadata
}
