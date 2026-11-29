import { describe, expect, it } from 'bun:test'

import { radioGroupVariants } from '../radio-group'

describe('RadioGroup', () => {
  it('rows stacks its options edge to edge with dividers', () => {
    const classes = radioGroupVariants({ layout: 'rows' }).split(' ')

    expect(classes).toContain('gap-0')
    expect(classes).toContain('divide-y')
  })

  it('tiles lays its options out as an auto-fit grid', () => {
    expect(radioGroupVariants({ layout: 'tiles' })).toContain('grid-cols-[repeat(auto-fit')
  })

  it('segmented runs its options in one muted track', () => {
    const classes = radioGroupVariants({ layout: 'segmented' }).split(' ')

    expect(classes).toContain('grid-flow-col')
    expect(classes).toContain('bg-muted')
  })
})
