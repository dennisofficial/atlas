import {
  ESkillEditorAction,
  initialSkillEditorState,
  skillEditorReducer,
  type SkillTextDocument,
} from '@dltech/atlas-client/settings'
import { EFontFamily, ETextRole, ETextTone, Input, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { useNavigation, usePreventRemove } from 'expo-router'
import { useEffect, useReducer, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { confirmAction } from '../settings/confirm-action'
import { FormMessage } from '../settings/form-message'
import { HeaderAction } from '../settings/header-action'
import { ActionRow, Section } from '../settings/settings-parts'
import type { SkillFilesApi } from './skill-files-api'

export const SkillTextEditor = ({
  doc,
  path,
  files,
  readOnly,
  onDirtyChange,
  onBusyChange,
}: {
  doc: SkillTextDocument
  path: string
  files: SkillFilesApi
  readOnly: boolean
  onBusyChange: (busy: boolean) => void
  onDirtyChange: (dirty: boolean) => void
}) => {
  const [state, dispatch] = useReducer(skillEditorReducer, doc, initialSkillEditorState)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const navigation = useNavigation()
  const dirty = state.draft !== state.saved.text || state.conflict !== null
  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])
  useEffect(() => {
    onBusyChange(busy)
    return () => onBusyChange(false)
  }, [busy, onBusyChange])
  usePreventRemove(dirty || busy, ({ data }) => {
    if (busy) return
    confirmAction({
      title: 'Discard changes?',
      message: `${path} has unsaved changes.`,
      confirmLabel: 'Discard',
      destructive: true,
      onConfirm: () => navigation.dispatch(data.action),
    })
  })

  const handleSave = async () => {
    if (busy || readOnly || !dirty) return
    setBusy(true)
    setFailure(null)
    setNotice(null)
    try {
      const result = await files.save({
        path,
        text: state.draft,
        baseRevision: state.saved.revision,
      })
      if (result.outcome === 'conflict') {
        dispatch({
          type: ESkillEditorAction.Conflict,
          theirs: result.theirs,
          revision: result.revision,
        })
        return
      }
      dispatch({ type: ESkillEditorAction.Saved, text: state.draft, revision: result.revision })
      setNotice('File saved.')
    } catch {
      setFailure('The file could not be saved. Your changes are still here.')
    } finally {
      setBusy(false)
    }
  }
  const handleDiscard = () => {
    dispatch({ type: ESkillEditorAction.Discard })
    setNotice(null)
  }
  return (
    <>
      {readOnly ? null : (
        <HeaderAction
          label="Save"
          accessibilityLabel="Save file"
          symbol="checkmark"
          disabled={!dirty || busy}
          onPress={() => void handleSave()}
        />
      )}
      {state.conflict === null ? null : (
        <Section title="This file changed elsewhere">
          <View style={styles.conflict}>
            <Text size={ETextRole.Sm}>
              Your changes are kept below. Keep mine uses the latest revision. Take theirs discards
              your changes.
            </Text>
            <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
              Latest version
            </Text>
            <Text size={ETextRole.Sm} family={EFontFamily.Mono}>
              {state.conflict}
            </Text>
          </View>
          <ActionRow label="Keep mine" loading={busy} onPress={() => void handleSave()} />
          <ActionRow label="Take theirs" loading={busy} onPress={handleDiscard} />
        </Section>
      )}
      <Section
        title={path}
        accessory={
          dirty && !readOnly ? (
            <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
              Unsaved changes
            </Text>
          ) : undefined
        }
      >
        <View style={styles.field}>
          <Input
            accessibilityLabel={path}
            multiline
            value={state.draft}
            onChangeText={(text) => {
              dispatch({ type: ESkillEditorAction.Edit, text })
              setNotice(null)
            }}
            editable={!readOnly && !busy}
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.input}
          />
        </View>
        {dirty && !readOnly ? <ActionRow label="Discard changes" onPress={handleDiscard} /> : null}
      </Section>
      {failure ? <FormMessage error text={failure} /> : null}
      {notice ? <FormMessage text={notice} /> : null}
    </>
  )
}

const styles = StyleSheet.create({
  field: { padding: space(3) },
  input: { minHeight: 300, fontFamily: 'JetBrainsMono_400Regular', textAlignVertical: 'top' },
  conflict: { padding: space(3), gap: space(2) },
})
