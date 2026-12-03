import type { TextareaRenderable } from '@opentui/core'
import { useCallback, useMemo, useRef, useState, type RefObject } from 'react'

import type { JsonValue } from '@dltech/atlas-core'
import {
  dataEditorReducer,
  draftError,
  EDataEditorAction,
  isDirty,
  parseDataDraft,
} from '@dltech/atlas-client/artifacts'

import { EArtifactsEditorMode, editorStateOf, type ArtifactsEditor } from './artifacts-panel-model'
import type { SessionApi } from './session-api'

export type ArtifactValueEditor = {
  editor: ArtifactsEditor | null
  error: string | null
  ref: RefObject<TextareaRenderable | null>
  handleOpen: (args: { mode: EArtifactsEditorMode; key: string; value?: JsonValue }) => void
  handleClose: () => void
  handleChange: () => void
  handleSave: () => void
}

const messageOf = (failure: unknown): string =>
  failure instanceof Error ? failure.message : String(failure)

export function useArtifactValueEditor(args: {
  api: SessionApi | null
  subdomain: string | null
  onSaved: () => void
}): ArtifactValueEditor {
  const [editor, setEditor] = useState<ArtifactsEditor | null>(null)
  const ref = useRef<TextareaRenderable | null>(null)

  const handleOpen = useCallback(
    (openArgs: { mode: EArtifactsEditorMode; key: string; value?: JsonValue }) => {
      setEditor({
        mode: openArgs.mode,
        state: editorStateOf({ key: openArgs.key, value: openArgs.value }),
      })
    },
    [],
  )

  const handleClose = useCallback(() => setEditor(null), [])

  const handleChange = useCallback(() => {
    const target = ref.current
    if (target === null) return
    setEditor((held) =>
      held === null
        ? null
        : {
            ...held,
            state: dataEditorReducer(held.state, {
              type: EDataEditorAction.Edited,
              draft: target.plainText,
            }),
          },
    )
  }, [])

  const handleSave = useCallback(() => {
    if (editor === null || args.api === null || args.subdomain === null) return
    const target = ref.current
    const draft = dataEditorReducer(editor.state, {
      type: EDataEditorAction.Edited,
      draft: target === null ? editor.state.draft : target.plainText,
    })
    const parsed = parseDataDraft(draft.draft)
    if (!parsed.ok) {
      setEditor({
        ...editor,
        state: dataEditorReducer(draft, {
          type: EDataEditorAction.SaveFailed,
          error: parsed.error,
        }),
      })
      return
    }
    if (!isDirty(draft)) {
      setEditor(null)
      return
    }

    const key = draft.key
    const subdomain = args.subdomain
    setEditor({
      ...editor,
      state: dataEditorReducer(draft, { type: EDataEditorAction.SaveStarted }),
    })
    void args.api.artifactDataSet({ subdomain, key, value: parsed.value }).then(
      () => {
        setEditor(null)
        args.onSaved()
      },
      (failure: unknown) =>
        setEditor((held) =>
          held === null
            ? null
            : {
                ...held,
                state: dataEditorReducer(held.state, {
                  type: EDataEditorAction.SaveFailed,
                  error: messageOf(failure),
                }),
              },
        ),
    )
  }, [args, editor])

  const error =
    editor === null
      ? null
      : (editor.state.error ?? (isDirty(editor.state) ? draftError(editor.state) : null))

  return useMemo(
    () => ({ editor, error, ref, handleOpen, handleClose, handleChange, handleSave }),
    [editor, error, handleChange, handleClose, handleOpen, handleSave],
  )
}
