import { backlogDraftOf, type BacklogItemDraft } from '@dltech/atlas-client/backlog'
import { Button, EButtonSize, EButtonVariant, Spinner, useTheme } from '@dltech/atlas-ui-native'
import { router, Stack } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { Platform, StyleSheet, View } from 'react-native'

import { TabScroll } from '../../layout/tab-scroll'
import { useModalDismissLock } from '../../projects/use-modal-dismiss-lock'
import { EResourceState } from '../../settings/api-resource-state'
import { FormMessage } from '../../settings/form-message'
import { HeaderAction } from '../../settings/header-action'
import { StatusRows } from '../../settings/settings-parts'
import { useApiResource } from '../../settings/use-api-resource'
import { failureMessageOf } from '../backlog-alerts'
import { notifyBacklogChanged } from '../backlog-changes'
import { backlogItemRouteOf } from '../backlog-routes'
import { useBacklogClient } from '../use-backlog-client'
import { useProjectRoutines } from '../use-project-routines'
import { BacklogFields } from './backlog-fields'
import { saveBacklogDraft } from './backlog-save'

const handleClose = () => router.back()

const cancelOptionsOf = ({ disabled }: { disabled: boolean }) =>
  Platform.OS === 'ios'
    ? {
        unstable_headerLeftItems: () => [
          {
            type: 'button' as const,
            label: 'Cancel',
            accessibilityLabel: 'Cancel',
            icon: { type: 'sfSymbol' as const, name: 'xmark' as const },
            onPress: handleClose,
            disabled,
          },
        ],
      }
    : {
        headerLeft: () => (
          <Button
            label="Cancel"
            variant={EButtonVariant.Ghost}
            size={EButtonSize.Sm}
            disabled={disabled}
            onPress={handleClose}
          />
        ),
      }

export const BacklogFormScreen = ({
  projectId,
  number,
  routineId,
}: {
  projectId: string
  number: number | undefined
  routineId: string | undefined
}) => {
  const theme = useTheme()
  const client = useBacklogClient()
  const routines = useProjectRoutines(projectId)
  const load = useCallback(async (): Promise<BacklogItemDraft | null> => {
    if (client === null || number === undefined) return null
    return backlogDraftOf({ item: (await client.read({ projectId, number })).item })
  }, [client, projectId, number])
  const held = useApiResource({ load, deps: [load] })
  const before = number === undefined ? backlogDraftOf({ routineId }) : held.data
  const [edited, setEdited] = useState<BacklogItemDraft | null>(null)
  const inFlight = useRef(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const draft = edited ?? before
  const creating = number === undefined
  useModalDismissLock(saving)

  const handleChange = (changes: Partial<BacklogItemDraft>) => {
    if (draft !== null) setEdited({ ...draft, ...changes })
  }

  const handleSave = async () => {
    if (client === null || before === null || draft === null || inFlight.current) return
    inFlight.current = true
    setSaving(true)
    setFailure(null)
    try {
      const saved = await saveBacklogDraft({ client, projectId, number, before, draft })
      if (saved.ok) {
        notifyBacklogChanged(projectId)
        router.back()
        if (saved.createdNumber !== undefined) {
          router.push(backlogItemRouteOf({ projectId, number: saved.createdNumber }))
        }
        return
      }
      setFailure(saved.reason)
    } catch (error) {
      setFailure(failureMessageOf(error))
    }
    inFlight.current = false
    setSaving(false)
  }

  return (
    <TabScroll avoidsKeyboard>
      <Stack.Screen options={cancelOptionsOf({ disabled: saving })} />
      <HeaderAction
        label={creating ? 'Add' : 'Save'}
        accessibilityLabel={creating ? 'Add item' : 'Save item'}
        symbol="checkmark"
        disabled={saving || draft === null || client === null}
        onPress={() => void handleSave()}
      />
      {saving ? (
        <View style={styles.spinner}>
          <Spinner color={theme.primary} size={20} />
        </View>
      ) : null}
      {failure === null ? null : <FormMessage error text={failure} />}
      {draft === null ? (
        <StatusRows
          state={held.state === EResourceState.Failed ? held.state : EResourceState.Loading}
          onRetry={held.reload}
          failure="This item could not be loaded."
        />
      ) : (
        <BacklogFields
          draft={draft}
          routines={routines}
          editable={!saving}
          onChange={handleChange}
        />
      )}
    </TabScroll>
  )
}

const styles = StyleSheet.create({
  spinner: {
    alignItems: 'center',
  },
})
