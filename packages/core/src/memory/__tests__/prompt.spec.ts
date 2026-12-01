import { describe, expect, it } from 'bun:test'
import { memoryPromptText } from '../prompt'

describe('memoryPromptText', () => {
  it('keeps harness behaviour out of memory', () => {
    const text = memoryPromptText()
    expect(text).toContain('Do not save how the Atlas harness itself behaves or misbehaves')
    expect(text).toContain('a harness defect to fix in its code')
  })

  it('keeps the reason rather than the fact that can change', () => {
    const text = memoryPromptText()
    expect(text).toContain('save the reason, not the fact that can change')
  })

  it('leaves the parameters of the memory tool to its description', () => {
    const text = memoryPromptText()
    expect(text).not.toContain('How to save one')
    expect(text).not.toContain('revision')
  })
})
