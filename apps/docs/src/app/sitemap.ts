import type { MetadataRoute } from 'next'
import { guides } from '../source'

export const dynamic = 'force-static'
export default function sitemap(): MetadataRoute.Sitemap {
  return ['/', ...guides.map((page) => page.url)].map((path) => ({
    url: `https://docs.byatlas.io${path}`,
  }))
}
