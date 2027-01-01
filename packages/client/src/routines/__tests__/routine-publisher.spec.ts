import { EPublisher } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { ROUTINE_PUBLISHER_OPTIONS, routinePublisherLabelOf } from '../routine-publisher'

describe('the words for a routine publisher', () => {
  it('offers the operator first, then the Atlas bot', () => {
    expect(ROUTINE_PUBLISHER_OPTIONS).toEqual([
      { value: EPublisher.Operator, label: 'You' },
      { value: EPublisher.AtlasBot, label: 'Atlas bot' },
    ])
  })

  it('names the publisher of a routine', () => {
    expect(routinePublisherLabelOf(EPublisher.AtlasBot)).toBe('Atlas bot')
    expect(routinePublisherLabelOf(EPublisher.Operator)).toBe('You')
  })

  it('names the operator when a server sends no publisher', () => {
    expect(routinePublisherLabelOf(undefined)).toBe('You')
  })
})
