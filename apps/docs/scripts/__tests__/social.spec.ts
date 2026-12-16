import { expect, test } from 'bun:test'
import { home, socialMetadata } from '../../src/social'

for (const page of [
  home,
  { url: '/sdk', title: 'Atlas Agent SDK guides', description: 'Build an agent.' },
  { url: '/cloud/projects', title: 'Projects', description: 'Connect a repository.' },
]) {
  test(`shares ${page.url} with its own absolute large preview`, () => {
    const { openGraph, twitter } = socialMetadata(page)
    const url = `https://docs.byatlas.io${page.url}`
    expect(openGraph.url).toBe(url)
    expect(openGraph.title).toBe(page.title)
    expect(openGraph.description).toBe(page.description)
    const image = openGraph.images[0]
    expect(image?.url).toBe(
      `https://docs.byatlas.io/og${page.url === '/' ? '/index' : page.url}.png`,
    )
    expect(image?.alt).toContain(page.title)
    expect(image).toMatchObject({ width: 1200, height: 630, type: 'image/png' })
    expect(twitter).toMatchObject({
      card: 'summary_large_image',
      title: page.title,
      description: page.description,
      images: [image],
    })
  })
}
