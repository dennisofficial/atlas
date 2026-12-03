import { parseDataDraft } from './data-value'

export type DataEditorState = {
  key: string
  saved: string
  draft: string
  error: string | null
  saving: boolean
}

export enum EDataEditorAction {
  Loaded = 'loaded',
  Edited = 'edited',
  SaveStarted = 'save-started',
  Saved = 'saved',
  SaveFailed = 'save-failed',
  Reverted = 'reverted',
}

export type DataEditorAction =
  | { type: EDataEditorAction.Loaded; key: string; saved: string }
  | { type: EDataEditorAction.Edited; draft: string }
  | { type: EDataEditorAction.SaveStarted }
  | { type: EDataEditorAction.Saved; saved: string }
  | { type: EDataEditorAction.SaveFailed; error: string }
  | { type: EDataEditorAction.Reverted }

export const initialDataEditorState: DataEditorState = {
  key: '',
  saved: '',
  draft: '',
  error: null,
  saving: false,
}

export const dataEditorReducer = (
  state: DataEditorState,
  action: DataEditorAction,
): DataEditorState => {
  switch (action.type) {
    case EDataEditorAction.Loaded:
      return {
        key: action.key,
        saved: action.saved,
        draft: action.saved,
        error: null,
        saving: false,
      }
    case EDataEditorAction.Edited:
      return { ...state, draft: action.draft }
    case EDataEditorAction.SaveStarted:
      return { ...state, saving: true, error: null }
    case EDataEditorAction.Saved:
      return { ...state, saved: action.saved, saving: false, error: null }
    case EDataEditorAction.SaveFailed:
      return { ...state, saving: false, error: action.error }
    case EDataEditorAction.Reverted:
      return { ...state, draft: state.saved, error: null }
  }
}

export const isDirty = (state: DataEditorState): boolean => state.draft !== state.saved

export const draftError = (state: DataEditorState): string | null => {
  const parsed = parseDataDraft(state.draft)
  return parsed.ok ? null : parsed.error
}

export const canSave = (state: DataEditorState): boolean =>
  !state.saving && isDirty(state) && draftError(state) === null
