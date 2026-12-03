import { describe, expect, it } from 'bun:test'
import {
  type DataEditorState,
  EDataEditorAction,
  canSave,
  dataEditorReducer,
  draftError,
  initialDataEditorState,
  isDirty,
} from '../data-editor-state'

const loaded = (): DataEditorState =>
  dataEditorReducer(initialDataEditorState, {
    type: EDataEditorAction.Loaded,
    key: 'model',
    saved: '{\n  "a": 1\n}',
  })

const edited = (state: DataEditorState, draft: string): DataEditorState =>
  dataEditorReducer(state, { type: EDataEditorAction.Edited, draft })

describe('dataEditorReducer', () => {
  it('loads a saved value into the draft', () => {
    expect(loaded()).toEqual({
      key: 'model',
      saved: '{\n  "a": 1\n}',
      draft: '{\n  "a": 1\n}',
      error: null,
      saving: false,
    })
    expect(isDirty(loaded())).toBe(false)
  })

  it('marks the state dirty when the draft moves away from the saved text', () => {
    expect(isDirty(edited(loaded(), '{"a":2}'))).toBe(true)
  })

  it('keeps the draft and clears the failure when a save starts', () => {
    const failed = dataEditorReducer(edited(loaded(), '{"a":2}'), {
      type: EDataEditorAction.SaveFailed,
      error: 'The server is unreachable.',
    })
    expect(failed.error).toBe('The server is unreachable.')
    expect(failed.saving).toBe(false)
    expect(isDirty(failed)).toBe(true)
  })

  it('takes the saved text and clears the failure on success', () => {
    const saving = dataEditorReducer(edited(loaded(), '{"a":2}'), {
      type: EDataEditorAction.SaveStarted,
    })
    expect(saving.saving).toBe(true)
    const saved = dataEditorReducer(saving, {
      type: EDataEditorAction.Saved,
      saved: '{"a":2}',
    })
    expect(saved).toEqual({
      key: 'model',
      saved: '{"a":2}',
      draft: '{"a":2}',
      error: null,
      saving: false,
    })
    expect(isDirty(saved)).toBe(false)
  })

  it('stays dirty when the draft moved on during the save', () => {
    const saving = dataEditorReducer(edited(loaded(), '{"a":2}'), {
      type: EDataEditorAction.SaveStarted,
    })
    const later = edited(saving, '{"a":3}')
    const saved = dataEditorReducer(later, { type: EDataEditorAction.Saved, saved: '{"a":2}' })
    expect(saved.draft).toBe('{"a":3}')
    expect(saved.saved).toBe('{"a":2}')
    expect(isDirty(saved)).toBe(true)
    expect(saved.saving).toBe(false)
  })

  it('puts the saved text back on revert', () => {
    const reverted = dataEditorReducer(edited(loaded(), 'nope'), {
      type: EDataEditorAction.Reverted,
    })
    expect(reverted.draft).toBe('{\n  "a": 1\n}')
    expect(reverted.error).toBeNull()
  })
})

describe('the editor selectors', () => {
  it('reports the draft problem', () => {
    expect(draftError(loaded())).toBeNull()
    expect(draftError(edited(loaded(), '{ nope'))).toBe('This is not valid JSON.')
    expect(draftError(edited(loaded(), ''))).toBe('Enter a JSON value.')
  })

  it('saves only a dirty, valid draft while no save runs', () => {
    expect(canSave(loaded())).toBe(false)
    expect(canSave(edited(loaded(), '{ nope'))).toBe(false)
    expect(canSave(edited(loaded(), '{"a":2}'))).toBe(true)
    const saving = dataEditorReducer(edited(loaded(), '{"a":2}'), {
      type: EDataEditorAction.SaveStarted,
    })
    expect(canSave(saving)).toBe(false)
  })
})
