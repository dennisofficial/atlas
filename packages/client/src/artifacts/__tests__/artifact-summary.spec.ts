import { describe, expect, it } from 'bun:test'
import { artifactHostOf, artifactPreviewUrlOf, artifactStatusLabelOf } from '../artifact-summary'

describe('artifactStatusLabelOf', () => {
  it('labels every status', () => {
    expect(artifactStatusLabelOf('ready')).toBe('Live')
    expect(artifactStatusLabelOf('building')).toBe('Building')
    expect(artifactStatusLabelOf('failed')).toBe('Failed')
  })
})

describe('artifactPreviewUrlOf', () => {
  const artifact = {
    url: 'https://quiet-otter.byatlas.site/',
    updatedAt: '2026-12-16T10:00:00.000Z',
  }
  it('requests a static image with a distinct cache key after a publish', () => {
    const ready = { ...artifact, status: 'ready' as const }
    const url = new URL(artifactPreviewUrlOf(ready) ?? '')
    expect(url.origin).toBe('https://quiet-otter.byatlas.site')
    expect(url.pathname).toBe('/_atlas/preview.jpg')
    expect(url.searchParams.get('v')).toBe(artifact.updatedAt)
    expect(artifactPreviewUrlOf({ ...ready, updatedAt: '2026-12-16T11:00:00.000Z' })).not.toBe(
      url.href,
    )
  })
  it('does not request a preview without a live version', () => {
    expect(artifactPreviewUrlOf({ ...artifact, status: 'failed' })).toBeUndefined()
    expect(artifactPreviewUrlOf({ ...artifact, status: 'building' })).toBeUndefined()
  })
})

describe('artifactHostOf', () => {
  it('returns the host of an artifact URL', () => {
    expect(artifactHostOf('https://quiet-otter.byatlas.site')).toBe('quiet-otter.byatlas.site')
    expect(artifactHostOf('https://quiet-otter.byatlas.site/notes/index.html')).toBe(
      'quiet-otter.byatlas.site',
    )
  })
  it('keeps a value without a scheme readable', () => {
    expect(artifactHostOf('quiet-otter.byatlas.site')).toBe('quiet-otter.byatlas.site')
  })
})
