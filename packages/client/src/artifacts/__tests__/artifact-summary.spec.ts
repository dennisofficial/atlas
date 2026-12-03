import { describe, expect, it } from 'bun:test'
import { artifactHostOf, artifactStatusLabelOf } from '../artifact-summary'

describe('artifactStatusLabelOf', () => {
  it('labels every status', () => {
    expect(artifactStatusLabelOf('ready')).toBe('Live')
    expect(artifactStatusLabelOf('building')).toBe('Building')
    expect(artifactStatusLabelOf('failed')).toBe('Failed')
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
