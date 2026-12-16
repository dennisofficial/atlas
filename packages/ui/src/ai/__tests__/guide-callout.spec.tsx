import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { EGuideCallout, GuideCallout } from '../guide-callout'

describe('GuideCallout', () => {
  it('labels a generic note when no title is given', () => {
    const html = renderToStaticMarkup(<GuideCallout>Saved automatically.</GuideCallout>)

    expect(html).toContain('data-slot="alert"')
    expect(html).toContain('Note')
    expect(html).toContain('Saved automatically.')
  })

  it('takes the title it is given', () => {
    const html = renderToStaticMarkup(
      <GuideCallout type={EGuideCallout.Warning} title="Rotate the key">
        A committed key is public.
      </GuideCallout>,
    )

    expect(html).toContain('Rotate the key')
    expect(html).toContain('text-warning')
  })

  it('keeps an info callout on the foreground tone', () => {
    const html = renderToStaticMarkup(
      <GuideCallout type={EGuideCallout.Info}>Any key works.</GuideCallout>,
    )

    expect(html).toContain('text-foreground')
  })

  it('tints a tip with the success tone', () => {
    const html = renderToStaticMarkup(
      <GuideCallout type={EGuideCallout.Tip}>Run it with Bun.</GuideCallout>,
    )

    expect(html).toContain('text-success')
  })
})
