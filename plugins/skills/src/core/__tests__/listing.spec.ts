import { describe, expect, it } from 'bun:test'

import {
  renderSkillListing,
  SKILL_LISTING_MAX_DESCRIPTION_CHARS,
  SKILL_LISTING_MIN_DESCRIPTION_CHARS,
} from '../listing'

const entry = (name: string, description: string, whenToUse?: string) => ({
  name,
  description,
  whenToUse,
})

describe('renderSkillListing', () => {
  it('renders nothing for no entries', () => {
    expect(renderSkillListing({ entries: [] })).toBe('')
  })

  it('renders one line per skill with the description then Use when', () => {
    expect(
      renderSkillListing({
        entries: [entry('alpha', 'does alpha', 'alpha is asked'), entry('beta', 'does beta')],
      }),
    ).toBe('- alpha: does alpha Use when: alpha is asked\n- beta: does beta')
  })

  it('renders a bare name when there is nothing to say', () => {
    expect(renderSkillListing({ entries: [entry('review', '')] })).toBe('- review')
  })

  it('renders Use when alone when the description is blank', () => {
    expect(renderSkillListing({ entries: [entry('review', '  ', 'after a rebase')] })).toBe(
      '- review: Use when: after a rebase',
    )
  })

  it('truncates a long description to the given cap, ending in an ellipsis', () => {
    const rendered = renderSkillListing({
      entries: [entry('review', 'd'.repeat(50))],
      maxDescriptionChars: 10,
    })
    expect(rendered).toBe(`- review: ${'d'.repeat(9)}…`)
  })

  it('keeps a summary exactly at the cap', () => {
    const rendered = renderSkillListing({
      entries: [entry('review', 'd'.repeat(10))],
      maxDescriptionChars: 10,
    })
    expect(rendered).toBe(`- review: ${'d'.repeat(10)}`)
  })

  it('cuts without an ellipsis at a cap of one or less', () => {
    const one = renderSkillListing({ entries: [entry('review', 'abc')], maxDescriptionChars: 1 })
    const none = renderSkillListing({ entries: [entry('review', 'abc')], maxDescriptionChars: 0 })
    expect(one).toBe('- review: a')
    expect(none).toBe('- review')
  })

  it('trims the space before the ellipsis', () => {
    const rendered = renderSkillListing({
      entries: [entry('review', 'abcd efgh ijkl')],
      maxDescriptionChars: 6,
    })
    expect(rendered).toBe('- review: abcd…')
  })

  it('drops descriptions from the end until the listing fits its budget', () => {
    const entries = [
      entry('first', 'aaaaaaaaaa'),
      entry('second', 'bbbbbbbbbb'),
      entry('third', 'cccccccccc'),
    ]
    expect(renderSkillListing({ entries, budgetChars: 40 })).toBe(
      '- first: aaaaaaaaaa\n- second\n- third',
    )
  })

  it('keeps every name when nothing fits', () => {
    const entries = [entry('first', 'does a thing'), entry('second', 'does a thing')]
    expect(renderSkillListing({ entries, budgetChars: 1 })).toBe('- first\n- second')
  })

  it('leaves the listing whole when it is inside the budget', () => {
    expect(renderSkillListing({ entries: [entry('first', 'a')], budgetChars: 1000 })).toBe(
      '- first: a',
    )
  })

  it('caps one description at 1536 characters', () => {
    const rendered = renderSkillListing({ entries: [entry('alpha', 'x'.repeat(4000))] })
    const summary = rendered.replace('- alpha: ', '')
    expect(summary.length).toBe(SKILL_LISTING_MAX_DESCRIPTION_CHARS)
    expect(summary.endsWith('…')).toBe(true)
  })

  it('shrinks descriptions to fit the budget without dropping a name', () => {
    const entries = Array.from({ length: 5 }, (_, at) => entry(`s${at}`, 'y'.repeat(400)))
    const full = renderSkillListing({ entries })
    const rendered = renderSkillListing({ entries, budgetChars: Math.floor(full.length / 2) })
    expect(rendered.length).toBeLessThanOrEqual(Math.floor(full.length / 2))
    for (const one of entries) expect(rendered).toContain(`- ${one.name}`)
    expect(rendered).toContain('…')
  })

  it('drops descriptions, then every name, when even the floor does not fit', () => {
    const entries = [entry('alpha', 'z'.repeat(400)), entry('beta', 'z'.repeat(400))]
    const descriptionsGone = renderSkillListing({ entries, budgetChars: 40 })
    expect(descriptionsGone).toBe('- alpha\n- beta')

    const tight = entries.map((one) => ({ ...one, name: `${one.name}${'n'.repeat(40)}` }))
    expect(renderSkillListing({ entries: tight, budgetChars: 10 })).toContain('- ')
    expect(renderSkillListing({ entries: tight, budgetChars: 10 }).length).toBeGreaterThanOrEqual(
      tight.length * 3,
    )
  })

  it('keeps the floor long enough to still be a description', () => {
    const entries = [entry('alpha', 'q'.repeat(600))]
    const rendered = renderSkillListing({
      entries,
      budgetChars: SKILL_LISTING_MIN_DESCRIPTION_CHARS + 20,
    })
    expect(rendered.startsWith('- alpha: q')).toBe(true)
  })
})
