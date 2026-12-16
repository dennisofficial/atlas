import { describe, expect, it } from 'bun:test'
import { memoryPromptText } from '../prompt'

describe('memoryPromptText', () => {
  const text = memoryPromptText()

  it('limits memory to durable information outside the checkout', () => {
    expect(text).toContain('user preferences globally')
    expect(text).toContain('feedback, project decisions and external references')
    expect(text).toContain('Save the reason')
    expect(text).toContain('not temporary state, facts from the repo or Atlas harness defects')
    expect(text).not.toContain('revision')
  })

  it('treats retrieved entries as fallible context, not authority', () => {
    expect(text).toContain('unless the operator says to ignore')
    expect(text).toContain('not permission')
    expect(text).toContain('Verify remembered facts')
    expect(text).toContain('Current evidence wins')
  })
})
