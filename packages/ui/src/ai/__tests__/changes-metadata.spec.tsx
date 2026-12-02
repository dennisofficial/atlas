import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { ChangesPanel, type ChangedFile } from '../changes-panel'
import { EFileChange } from '../file-tree'
import { Counts } from '../internal/changes-format'

const SCOPES = [{ id: 'all', label: 'All changes' }]

const FILES: ChangedFile[] = [
  { path: 'src/a/added.ts', added: 3, removed: 0, change: EFileChange.Added },
  { path: 'src/a/modified.tsx', added: 2, removed: 1, change: EFileChange.Modified },
  { path: 'src/b/deleted.ts', added: 0, removed: 4, change: EFileChange.Deleted },
  { path: 'src/b/empty.bin', added: 0, removed: 0, change: EFileChange.Modified },
]

const render = (extra: Partial<Parameters<typeof ChangesPanel>[0]> = {}) =>
  renderToStaticMarkup(<ChangesPanel files={FILES} scopes={SCOPES} scope="all" {...extra} />)

const rowOf = (html: string, marker: string): string => {
  const markerAt = html.indexOf(marker)
  const start = html.lastIndexOf('<li', markerAt)
  return html.slice(start, html.indexOf('</li>', markerAt))
}

describe('Counts', () => {
  it('shows only the added side when nothing was removed', () => {
    const html = renderToStaticMarkup(<Counts added={4} removed={0} />)

    expect(html).toContain('+4')
    expect(html).not.toContain('−')
    expect(html).not.toContain('+0')
  })

  it('shows only the removed side when nothing was added', () => {
    const html = renderToStaticMarkup(<Counts added={0} removed={6} />)

    expect(html).toContain('−6')
    expect(html).not.toContain('+0')
  })

  it('shows both sides when both changed', () => {
    const html = renderToStaticMarkup(<Counts added={2} removed={3} />)

    expect(html).toContain('+2')
    expect(html).toContain('−3')
  })

  it('renders nothing for a file with no line changes', () => {
    expect(renderToStaticMarkup(<Counts added={0} removed={0} />)).toBe('')
  })

  it('keeps the abbreviated large-count format', () => {
    const html = renderToStaticMarkup(<Counts added={2200} removed={12000} />)

    expect(html).toContain('+2.2k')
    expect(html).toContain('−12k')
  })

  it('takes a row layout class without losing its own treatment', () => {
    const html = renderToStaticMarkup(
      <Counts added={1} removed={1} className="min-w-20 justify-end" />,
    )

    expect(html).toContain('min-w-20')
    expect(html).toContain('justify-end')
    expect(html).toContain('font-mono')
    expect(html).toContain('tabular-nums')
  })
})

describe('change rows metadata', () => {
  it('never shows a zero term', () => {
    const html = render({ layout: 'tree' })

    expect(html).not.toContain('+0')
    expect(html).not.toContain('−0')
  })

  it('replaces the raw change letter with a labelled status icon', () => {
    const html = render({ layout: 'flat' })

    expect(html).not.toContain('>A<')
    expect(html).not.toContain('>M<')
    expect(html).not.toContain('>D<')
    expect(html).toContain('data-change-status="added"')
    expect(html).toContain('data-change-status="modified"')
    expect(html).toContain('data-change-status="deleted"')
    expect(html).toContain('aria-label="Added file"')
    expect(html).toContain('aria-label="Modified file"')
    expect(html).toContain('aria-label="Deleted file"')
    expect(html).toContain('title="Added file"')
    expect(html).toContain('title="Modified file"')
    expect(html).toContain('title="Deleted file"')
  })

  it('puts the status before the trailing counts in a file row', () => {
    const row = rowOf(render({ layout: 'flat' }), 'data-changed-path="src/a/modified.tsx"')

    expect(row).toContain('data-change-status="modified"')
    expect(row.indexOf('data-change-status')).toBeLessThan(row.indexOf('data-change-counts'))
  })

  it('gives a file row and a closed folder row the same trailing counts group', () => {
    const html = render({ layout: 'tree', collapsedFolders: ['src/a'] })
    const folder = rowOf(html, 'data-changed-folder="src/a"')
    const file = rowOf(html, 'data-changed-path="src/b/deleted.ts"')

    expect(folder).toContain('data-change-counts')
    expect(folder).toContain('+5')
    expect(folder).toContain('−1')
    expect(folder).toContain('min-w-20')
    expect(folder).toContain('justify-end')
    expect(file).toContain('min-w-20')
    expect(file).toContain('justify-end')
  })

  it('leaves the counts of an open folder to the rows inside it', () => {
    const folder = rowOf(render({ layout: 'tree' }), 'data-changed-folder="src/a"')

    expect(folder).not.toContain('data-change-counts')
  })

  it('invents no status for a folder row', () => {
    expect(rowOf(render({ layout: 'tree' }), 'data-changed-folder="src/a"')).not.toContain(
      'data-change-status',
    )
  })

  it('drops the counts group for a file with no line changes', () => {
    const row = rowOf(render({ layout: 'tree' }), 'data-changed-path="src/b/empty.bin"')

    expect(row).not.toContain('data-change-counts')
  })
})
