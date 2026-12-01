import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { ChangesPanel, type ChangedFile, type ChangesLayout } from '../changes-panel'
import type { DiffLine } from '../diff-viewer'
import { EFileChange } from '../file-tree'

const LINES: DiffLine[] = [
  { kind: 'remove', text: 'old line', oldNumber: 1 },
  { kind: 'add', text: 'new line', newNumber: 1 },
]

const FILES: ChangedFile[] = [
  {
    path: 'packages/ui/src/ai/plan.tsx',
    added: 2,
    removed: 1,
    change: EFileChange.Modified,
    lines: LINES,
  },
  { path: 'README.md', added: 3, removed: 0, change: EFileChange.Added },
]

const SCOPES = [{ id: 'all', label: 'All changes' }]

const render = (extra: Partial<Parameters<typeof ChangesPanel>[0]> = {}) =>
  renderToStaticMarkup(<ChangesPanel files={FILES} scopes={SCOPES} scope="all" {...extra} />)

const rowOf = (html: string, path: string): string => {
  const at = html.indexOf(`data-changed-path="${path}"`)
  return html.slice(html.lastIndexOf('<li', at), html.indexOf('</li>', at))
}

const buttonTagOf = (row: string): string => {
  const start = row.indexOf('<button')
  return row.slice(start, row.indexOf('>', start))
}

const folderTagOf = (html: string, path: string): string => {
  const at = html.indexOf(`data-changed-folder="${path}"`)
  const start = html.lastIndexOf('<button', at)
  return html.slice(start, html.indexOf('>', start))
}

describe('ChangesPanel file selection mode', () => {
  it('marks the selected tree row without an expansion state', () => {
    const html = render({ layout: 'tree', selectedPath: 'README.md', onSelectFile: () => {} })
    const selected = buttonTagOf(rowOf(html, 'README.md'))
    const other = buttonTagOf(rowOf(html, 'packages/ui/src/ai/plan.tsx'))

    expect(selected).toContain('aria-current="true"')
    expect(selected).not.toContain('aria-expanded')
    expect(other).not.toContain('aria-current')
    expect(other).not.toContain('aria-expanded')
  })

  it('keeps folders expandable in selection mode', () => {
    const html = render({ layout: 'tree', onSelectFile: () => {} })

    expect(folderTagOf(html, 'packages/ui/src/ai')).toContain('aria-expanded="true"')
  })

  it('marks the selected flat row without an expansion state', () => {
    const html = render({ layout: 'flat', selectedPath: 'README.md', onSelectFile: () => {} })
    const selected = buttonTagOf(rowOf(html, 'README.md'))

    expect(selected).toContain('aria-current="true"')
    expect(selected).not.toContain('aria-expanded')
  })

  it('draws a file type icon in the chevron slot of a selectable row', () => {
    const html = render({ layout: 'tree', onSelectFile: () => {} })

    expect(rowOf(html, 'README.md')).toContain('<svg')
  })

  it('renders no inline diff even when the row is expanded', () => {
    const html = render({
      layout: 'tree',
      expanded: ['packages/ui/src/ai/plan.tsx'],
      onSelectFile: () => {},
      renderDiff: (file) => <p>{file.path} diff from the host</p>,
    })

    expect(html).not.toContain('new line')
    expect(html).not.toContain('diff from the host')
  })

  it('renders the inline diff when no selection handler is given', () => {
    const html = render({
      layout: 'tree',
      expanded: ['packages/ui/src/ai/plan.tsx'],
      selectedPath: 'packages/ui/src/ai/plan.tsx',
    })

    expect(html).toContain('new line')
    expect(buttonTagOf(rowOf(html, 'packages/ui/src/ai/plan.tsx'))).toContain('aria-expanded')
  })
})

beforeAll(() => {
  GlobalRegistrator.register()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

const mount = async (layout: ChangesLayout) => {
  const selected: string[] = []
  const expanded: string[] = []
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () =>
    root.render(
      <ChangesPanel
        files={FILES}
        scopes={SCOPES}
        scope="all"
        layout={layout}
        expanded={[]}
        onExpandedChange={(paths) => expanded.push(...paths)}
        selectedPath="README.md"
        onSelectFile={(path) => selected.push(path)}
      />,
    ),
  )
  return {
    select: async (path: string) => {
      const row = container.querySelector<HTMLElement>(`[data-changed-path="${path}"]`)
      if (row === null) throw new Error(`${path} row did not render`)
      await act(async () => row.click())
    },
    selected,
    expanded,
    unmount: () => act(async () => root.unmount()),
  }
}

describe('clicking a selectable row', () => {
  it('selects the tree row once instead of expanding it', async () => {
    const panel = await mount('tree')

    await panel.select('packages/ui/src/ai/plan.tsx')

    expect(panel.selected).toEqual(['packages/ui/src/ai/plan.tsx'])
    expect(panel.expanded).toEqual([])
    await panel.unmount()
  })

  it('selects the flat row once instead of expanding it', async () => {
    const panel = await mount('flat')

    await panel.select('packages/ui/src/ai/plan.tsx')

    expect(panel.selected).toEqual(['packages/ui/src/ai/plan.tsx'])
    expect(panel.expanded).toEqual([])
    await panel.unmount()
  })
})
