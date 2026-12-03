import { describe, expect, it } from 'bun:test'

import { loadedDataDraftOf } from '../artifact-data-draft'

describe('the draft a stored value loads into', () => {
  it('starts empty when the key is not in the store', () => {
    expect(loadedDataDraftOf({ found: null })).toBe('')
  })

  it('keeps a stored null, which is a value', () => {
    expect(loadedDataDraftOf({ found: { value: null } })).toBe('null')
  })

  it('formats the stored value as JSON', () => {
    expect(loadedDataDraftOf({ found: { value: { theme: 'dark' } } })).toBe(
      '{\n  "theme": "dark"\n}',
    )
  })
})
