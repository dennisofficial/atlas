import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { EPublisher } from '@dltech/atlas-core'

import { RoutinePublisherField } from '../routine-publisher-field'

const markupOf = (value: EPublisher) =>
  renderToStaticMarkup(<RoutinePublisherField value={value} onChange={() => undefined} />)

describe('RoutinePublisherField', () => {
  it('offers the operator and the Atlas bot', () => {
    const markup = markupOf(EPublisher.Operator)

    expect(markup).toContain('Publishes as')
    expect(markup).toContain('You</option>')
    expect(markup).toContain('Atlas bot</option>')
  })

  it('selects the publisher of the routine', () => {
    expect(markupOf(EPublisher.AtlasBot)).toMatch(/value="atlas-bot" selected=""/)
    expect(markupOf(EPublisher.Operator)).toMatch(/value="operator" selected=""/)
  })
})
