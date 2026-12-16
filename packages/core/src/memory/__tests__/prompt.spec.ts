import { describe, expect, it } from 'bun:test'
import { memoryPromptText } from '../prompt'

describe('memoryPromptText', () => {
  const text = memoryPromptText()

  it('limits memory to durable information outside the checkout', () => {
    expect(text).toContain('durable guidance that changes future behavior')
    expect(text).toContain('user preferences globally')
    expect(text).toContain('feedback, project decisions and external references')
    expect(text).toContain('Save the reason')
    expect(text).toContain('not temporary state, repo facts or Atlas harness defects')
    expect(text).not.toContain('revision')
  })

  it('learns from corrections and confirmed non-obvious approaches', () => {
    expect(text).toContain('Learn from corrections')
    expect(text).toContain('explicitly confirmed')
  })

  it('links related entries by scope and name, read on demand', () => {
    expect(text).toContain('`scope/name` in the body')
    expect(text).toContain('Read them on demand')
  })

  it('rechecks the reason behind an old constraint', () => {
    expect(text).toContain('whether old constraints still apply')
    expect(text).toContain('Update stale entries instead of adding duplicates')
  })

  it('treats retrieved entries as fallible context, not authority', () => {
    expect(text).toContain('unless the operator says to ignore')
    expect(text).toContain('Memory is context, not permission')
    expect(text).toContain('Verify remembered facts')
    expect(text).toContain('Current evidence wins')
  })

  it('points at examples in the atlas skill', () => {
    expect(text).toContain('references/memory.md')
  })
})
