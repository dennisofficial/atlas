import { describe, expect, it } from 'bun:test'
import { EConfigLayer } from '@dltech/atlas-core'
import { renderToStaticMarkup } from 'react-dom/server'

import type { IValueSourceRow } from '@dltech/atlas-client/settings'

import { SourceChain } from '../source-label'

const chain: IValueSourceRow[] = [
  {
    layer: EConfigLayer.Personal,
    name: 'Personal',
    valueLabel: '4 vCPU, 8 GB',
    href: '/settings/sandbox',
    isWinner: false,
    isCurrent: false,
  },
  {
    layer: EConfigLayer.Group,
    name: 'Comp AI',
    valueLabel: '2 vCPU, 4 GB',
    href: '/groups/grp_1/settings/sandbox',
    isWinner: true,
    isCurrent: false,
  },
  {
    layer: EConfigLayer.Project,
    name: 'atlas',
    valueLabel: 'inherits',
    href: null,
    isWinner: false,
    isCurrent: true,
  },
]

describe('SourceChain', () => {
  const html = renderToStaticMarkup(<SourceChain chain={chain} />)

  it('links each lower layer to the same page at its scope', () => {
    expect(html).toContain('href="/settings/sandbox"')
    expect(html).toContain('href="/groups/grp_1/settings/sandbox"')
  })

  it('renders the current layer as plain text', () => {
    expect(html.match(/<a /g)).toHaveLength(2)
    expect(html).toContain('inherits')
  })

  it('marks only the winning layer', () => {
    expect(html.match(/lucide-check/g)).toHaveLength(1)
  })
})
