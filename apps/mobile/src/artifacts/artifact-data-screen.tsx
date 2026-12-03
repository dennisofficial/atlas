import {
  canSave,
  dataEditorReducer,
  draftError,
  EDataEditorAction,
  formatDataValue,
  initialDataEditorState,
  isDirty,
  parseDataDraft,
  validDataKey,
} from '@dltech/atlas-client/artifacts'
import { ETextRole, ETextTone, Input, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router, Stack, useNavigation, usePreventRemove } from 'expo-router'
import { useEffect, useReducer, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { useAuth } from '../auth/auth-provider'
import { useContentWidth } from '../layout/use-content-width'
import { pushedHeaderOptionsOf } from '../navigation/header-options'
import { EResourceState } from '../settings/api-resource-state'
import { confirmAction } from '../settings/confirm-action'
import { FormMessage } from '../settings/form-message'
import { HeaderAction } from '../settings/header-action'
import { ActionRow, EActionTone, Section, StatusRows } from '../settings/settings-parts'
import { ArtifactsScroll } from './artifacts-scroll'
import { useArtifactEntry, useArtifactsClient } from './use-artifacts'

export const ArtifactDataScreen = ({
  subdomain,
  dataKey,
}: {
  subdomain: string
  dataKey: string
}) => {
  const barWidth = useContentWidth()
  const { api } = useAuth()
  const client = useArtifactsClient({ api })
  const entry = useArtifactEntry({ api, subdomain, key: dataKey })
  const [state, dispatch] = useReducer(dataEditorReducer, initialDataEditorState)
  const [key, setKey] = useState(dataKey)
  const [currentKey, setCurrentKey] = useState(dataKey)
  const [busy, setBusy] = useState(false)
  const [exiting, setExiting] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const navigation = useNavigation()
  const loaded = entry.data

  useEffect(() => {
    if (loaded === null) return
    dispatch({
      type: EDataEditorAction.Loaded,
      key: dataKey,
      saved:
        loaded.found === null || loaded.found.value === null
          ? ''
          : formatDataValue(loaded.found.value),
    })
  }, [loaded, dataKey])

  const dirty = isDirty(state) || (currentKey === '' && key.trim().length > 0)
  const keyError = currentKey === '' ? validDataKey(key) : null
  const error = draftError(state)
  const saveable =
    canSave(state) && keyError === null && !busy && entry.state === EResourceState.Ready

  usePreventRemove((dirty || busy) && !exiting, ({ data }) => {
    if (busy) return
    confirmAction({
      title: 'Discard changes?',
      message: 'This value has unsaved changes.',
      confirmLabel: 'Discard',
      destructive: true,
      onConfirm: () => navigation.dispatch(data.action),
    })
  })

  const handleSave = async () => {
    if (client === null || !saveable) return
    const draft = parseDataDraft(state.draft)
    if (!draft.ok) return
    const target = currentKey === '' ? key.trim() : currentKey
    setBusy(true)
    setNotice(null)
    dispatch({ type: EDataEditorAction.SaveStarted })
    try {
      await client.dataSet({ subdomain, key: target, value: draft.value })
      dispatch({ type: EDataEditorAction.Saved, saved: state.draft })
      setCurrentKey(target)
      setKey(target)
      setNotice('Saved.')
    } catch {
      dispatch({
        type: EDataEditorAction.SaveFailed,
        error: 'The value could not be saved. Your changes are still here.',
      })
    } finally {
      setBusy(false)
    }
  }
  const handleDelete = () => {
    if (client === null || currentKey === '') return
    confirmAction({
      title: `Delete ${currentKey}?`,
      message: 'The key and its value are removed for every visitor. This cannot be undone.',
      confirmLabel: 'Delete key',
      destructive: true,
      onConfirm: () => void handleRemove(),
    })
  }
  const handleRemove = async () => {
    if (client === null) return
    setBusy(true)
    setExiting(true)
    setFailure(null)
    setNotice(null)
    try {
      await client.dataDelete({ subdomain, key: currentKey })
      router.back()
    } catch {
      setExiting(false)
      setFailure('The key could not be deleted. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ArtifactsScroll>
      <Stack.Screen
        options={pushedHeaderOptionsOf({
          title: currentKey === '' ? 'New key' : currentKey,
          barWidth,
          buttons: 2,
        })}
      />
      <HeaderAction
        label="Save"
        accessibilityLabel="Save value"
        symbol="checkmark"
        disabled={!saveable}
        onPress={() => void handleSave()}
      />
      <StatusRows
        state={entry.state}
        onRetry={entry.reload}
        failure="This value could not be loaded."
      />
      {entry.state === EResourceState.Ready ? (
        <>
          {currentKey === '' ? (
            <Section title="Key">
              <View style={styles.field}>
                <Input
                  value={key}
                  onChangeText={setKey}
                  placeholder="key"
                  autoCapitalize="none"
                  autoCorrect={false}
                  accessibilityLabel="Data key"
                  editable={!busy}
                />
              </View>
              {keyError === null ? null : <FormMessage error text={keyError} />}
            </Section>
          ) : null}
          <Section
            title="Value"
            accessory={
              dirty ? (
                <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
                  Unsaved changes
                </Text>
              ) : undefined
            }
          >
            <View style={styles.field}>
              <Input
                accessibilityLabel="JSON value"
                multiline
                value={state.draft}
                onChangeText={(text) => {
                  dispatch({ type: EDataEditorAction.Edited, draft: text })
                  setNotice(null)
                }}
                editable={!busy}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.input}
              />
            </View>
            {dirty && error !== null ? <FormMessage error text={error} /> : null}
            {isDirty(state) ? (
              <ActionRow
                label="Discard changes"
                onPress={() => dispatch({ type: EDataEditorAction.Reverted })}
              />
            ) : null}
            {currentKey === '' ? null : (
              <ActionRow
                label="Delete key"
                tone={EActionTone.Destructive}
                loading={busy}
                onPress={handleDelete}
              />
            )}
          </Section>
        </>
      ) : null}
      {state.error === null ? null : <FormMessage error text={state.error} />}
      {failure === null ? null : <FormMessage error text={failure} />}
      {notice === null ? null : <FormMessage text={notice} />}
    </ArtifactsScroll>
  )
}

const styles = StyleSheet.create({
  field: { padding: space(3) },
  input: { minHeight: 300, fontFamily: 'JetBrainsMono_400Regular', textAlignVertical: 'top' },
})
