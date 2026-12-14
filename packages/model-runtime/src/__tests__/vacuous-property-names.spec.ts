import { describe, expect, it } from 'bun:test'

import { withoutVacuousPropertyNames } from '../vacuous-property-names'

describe('withoutVacuousPropertyNames', () => {
  it('drops a propertyNames that only says the names are strings', () => {
    expect(
      withoutVacuousPropertyNames({
        type: 'object',
        propertyNames: { type: 'string' },
        properties: { env: { type: 'object', propertyNames: { type: 'string' } } },
      }),
    ).toEqual({ type: 'object', properties: { env: { type: 'object' } } })
  })

  it('keeps a propertyNames that says more than the type', () => {
    const schema = { type: 'object', propertyNames: { type: 'string', pattern: '^[A-Z]+$' } }
    expect(withoutVacuousPropertyNames(schema)).toEqual(schema)
  })

  it('keeps a propertyNames that is a list', () => {
    const schema = { type: 'object', propertyNames: ['string'] }
    expect(withoutVacuousPropertyNames(schema)).toEqual(schema)
  })

  it('cleans a named subschema keyword that holds a list as a list', () => {
    expect(
      withoutVacuousPropertyNames({ properties: [{ propertyNames: { type: 'string' } }] }),
    ).toEqual({ properties: [{}] })
  })

  it('hands back null and scalars as they came', () => {
    expect(withoutVacuousPropertyNames(null)).toBeNull()
    expect(withoutVacuousPropertyNames({ properties: null, default: 'x' })).toEqual({
      properties: null,
      default: 'x',
    })
  })
})
