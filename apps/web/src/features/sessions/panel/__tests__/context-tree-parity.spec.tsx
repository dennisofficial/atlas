import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { FileTree } from '@dltech/atlas-ui/ai/file-tree'

import { ContextMirrorBody } from '../details/context-section'
import { contextFileNodesOf } from '../details/context-file-nodes'

const noop = () => undefined

const FILES = [
  { path: 'sections/01-store.md' },
  { path: 'sections/nested/deep.md' },
  { path: 'notes.md' },
  { path: 'plan.md' },
]

const reference = () =>
  renderToStaticMarkup(
    <FileTree
      nodes={contextFileNodesOf({ files: FILES })}
      selected="plan.md"
      open={['sections', 'sections/nested']}
    />,
  )

const mirror = () =>
  renderToStaticMarkup(
    <ContextMirrorBody
      state="ready"
      files={FILES}
      open={['sections', 'sections/nested']}
      selectedPath="plan.md"
      onToggle={noop}
      onOpenFile={noop}
    />,
  )

describe('ContextMirrorBody over the shared FileTree', () => {
  it('renders the same markup as the Files tree with the same nodes', () => {
    expect(mirror()).toBe(reference())
  })

  it('keeps the canonical dense rows, guides, folder icons and one selected file', () => {
    const markup = mirror()
    expect(markup).toContain('font-mono text-xs')
    expect(markup).toContain('ml-4 border-l pl-1')
    expect(markup).toContain('group-data-panel-open/button:rotate-90')
    expect(markup.match(/aria-current="true"/g)).toHaveLength(1)
    expect(markup).toContain('data-panel-open=""')
  })

  it('draws no custom Expand or Open row labels', () => {
    const markup = mirror()
    expect(markup).not.toContain('aria-label="Expand')
    expect(markup).not.toContain('aria-label="Open')
  })

  it('shows no loading row for a fully mirrored directory', () => {
    expect(mirror()).not.toContain('Loading')
  })
})
