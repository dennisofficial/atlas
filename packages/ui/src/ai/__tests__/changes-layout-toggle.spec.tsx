import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { ChangesPanel, type ChangedFile, type ChangesLayout } from '../changes-panel'
import { EFileChange } from '../file-tree'

const FILES: ChangedFile[] = [
  {
    path: 'packages/ui/src/ai/plan.tsx',
    added: 2,
    removed: 1,
    change: EFileChange.Modified,
  },
  { path: 'README.md', added: 3, removed: 0, change: EFileChange.Added },
]

const SCOPES = [{ id: 'all', label: 'All changes' }]

const render = (layout?: ChangesLayout) =>
  renderToStaticMarkup(<ChangesPanel files={FILES} scopes={SCOPES} scope="all" layout={layout} />)

const tagOf = (html: string, label: string): string => {
  const labelAt = html.indexOf(`aria-label="${label}"`)
  return html.slice(html.lastIndexOf('<', labelAt), html.indexOf('>', labelAt))
}

describe('ChangesPanel default layout', () => {
  it('groups files under folders with the folder control selected', () => {
    const html = render()

    expect(html).toContain('data-changed-folder="packages/ui/src/ai"')
    expect(tagOf(html, 'Group files by directory')).toContain('aria-pressed="true"')
    expect(tagOf(html, 'List files flat')).toContain('aria-pressed="false"')
  })

  it('still honours an explicit flat layout', () => {
    const html = render('flat')

    expect(html).not.toContain('data-changed-folder')
    expect(tagOf(html, 'List files flat')).toContain('aria-pressed="true"')
  })
})

describe('LayoutToggle', () => {
  it('outlines the file layout group in both layouts', () => {
    expect(tagOf(render(), 'File layout')).toContain('data-variant="outline"')
    expect(tagOf(render('flat'), 'File layout')).toContain('data-variant="outline"')
  })
})
