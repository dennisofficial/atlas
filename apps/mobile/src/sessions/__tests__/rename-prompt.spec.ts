import { describe, expect, it } from 'bun:test'

import { askRename, RENAME_PROMPT_TITLE, renamePromptOf } from '../rename-prompt'

describe('renamePromptOf', () => {
  it('prefills the raw name', () => {
    expect(renamePromptOf({ rawName: 'Fix login' })).toEqual({
      title: RENAME_PROMPT_TITLE,
      defaultValue: 'Fix login',
      saveLabel: 'Save',
      cancelLabel: 'Cancel',
    })
  })

  it('prefills an empty field for an unnamed session', () => {
    expect(renamePromptOf({ rawName: null }).defaultValue).toBe('')
  })

  it('keeps a name that reads Untitled as a real name', () => {
    expect(renamePromptOf({ rawName: 'Untitled' }).defaultValue).toBe('Untitled')
  })
})

describe('askRename', () => {
  it('saves the answered name', () => {
    const saved: string[] = []
    askRename({
      rawName: 'Fix login',
      ask: ({ prompt, answered }) => {
        expect(prompt.defaultValue).toBe('Fix login')
        answered('Better name')
      },
      onSave: (name) => void saved.push(name),
    })
    expect(saved).toEqual(['Better name'])
  })

  it('does nothing when the prompt is cancelled', () => {
    const saved: string[] = []
    askRename({
      rawName: null,
      ask: ({ answered }) => answered(null),
      onSave: (name) => void saved.push(name),
    })
    expect(saved).toEqual([])
  })

  it('asks with the raw name of an unnamed session', () => {
    const defaults: string[] = []
    askRename({
      rawName: null,
      ask: ({ prompt, answered }) => {
        defaults.push(prompt.defaultValue)
        answered(null)
      },
      onSave: () => undefined,
    })
    expect(defaults).toEqual([''])
  })
})
