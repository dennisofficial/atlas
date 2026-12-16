import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { GuideTypeTable } from '../guide-type-table'

const members = [
  {
    name: 'model',
    type: 'LanguageModel',
    required: true,
    description: 'The model the agent calls.',
  },
  {
    name: 'approval',
    type: 'ApprovalPolicy',
    default: "'always'",
    members: [
      { name: 'always', type: 'literal' },
      { name: 'never', type: 'literal' },
    ],
  },
]

describe('GuideTypeTable', () => {
  it('lists the name, the type and the description of each member', () => {
    const html = renderToStaticMarkup(<GuideTypeTable members={members} />)

    expect(html).toContain('model')
    expect(html).toContain('LanguageModel')
    expect(html).toContain('The model the agent calls.')
  })

  it('marks a required member', () => {
    const html = renderToStaticMarkup(<GuideTypeTable members={members} />)

    expect(html).toContain('required')
  })

  it('shows a default value beside the type', () => {
    const html = renderToStaticMarkup(<GuideTypeTable members={members} />)

    expect(html).toContain('default &#x27;always&#x27;')
  })

  it('nests the members of an object type in a disclosure that opens', () => {
    const html = renderToStaticMarkup(<GuideTypeTable members={members} />)

    expect(html).toContain('<details')
    expect(html).toContain('2 properties')
    expect(html).toContain('always')
    expect(html).toContain('never')
  })

  it('renders an empty list without crashing', () => {
    expect(renderToStaticMarkup(<GuideTypeTable members={[]} />)).toContain(
      'data-slot="guide-type-table"',
    )
  })
})
