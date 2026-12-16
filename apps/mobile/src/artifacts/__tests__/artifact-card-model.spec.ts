import type { ArtifactSummary } from '@dltech/atlas-wire/web'
import { describe, expect, it } from 'bun:test'
import { artifactCardModelOf } from '../artifact-card-model'

const artifact: ArtifactSummary = {
  name: 'orthoscribe-billing-preview',
  subdomain: 'quiet-otter',
  url: 'https://quiet-otter.byatlas.site',
  updatedAt: '2026-12-16T10:00:00.000Z',
  status: 'ready',
}

describe('artifact grid card', () => {
  it('keeps the full name and live status accessible without a repeated label', () => {
    const card = artifactCardModelOf({ artifact })
    expect(card.label).toBe('Open orthoscribe-billing-preview')
    expect(card.showStatus).toBe(false)
    expect(card.status).toBe('Live')
    expect(card.preview).toContain('/_atlas/preview.jpg?v=')
  })

  it('shows a missing preview until reload, even if the version is unchanged', () => {
    const failed = artifact
    expect(artifactCardModelOf({ artifact, failed }).preview).toBeUndefined()
    const reloaded = { ...artifact }
    expect(artifactCardModelOf({ artifact: reloaded, failed }).preview).toBe(
      artifactCardModelOf({ artifact }).preview,
    )
  })

  it.each(['building', 'failed'] as const)(
    'shows the %s state instead of requesting an image',
    (status) => {
      const card = artifactCardModelOf({ artifact: { ...artifact, status } })
      expect(card.showStatus).toBe(true)
      expect(card.status.toLowerCase()).toBe(status)
      expect(card.preview).toBeUndefined()
    },
  )
})
