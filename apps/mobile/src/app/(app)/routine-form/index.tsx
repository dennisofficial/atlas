import { type RoutineDraft, routineEditOf, routineSaveOf } from '@dltech/atlas-client/routines'
import type { Routine } from '@dltech/atlas-protocol'
import { Button, EButtonSize, EButtonVariant, Spinner, useTheme } from '@dltech/atlas-ui-native'
import { router, Stack } from 'expo-router'
import { useRef, useState } from 'react'
import { Platform, StyleSheet, View } from 'react-native'

import { useModalDismissLock } from '../../../projects/use-modal-dismiss-lock'
import { notifyRoutinesChanged } from '../../../routines/routine-changes'
import { routineDetailRouteOf } from '../../../routines/routine-routes'
import { RoutineForm } from '../../../routines/form/routine-form'
import { ERoutineFormMode, useRoutineForm } from '../../../routines/form/routine-form-provider'
import { EResourceState } from '../../../settings/api-resource-state'
import { HeaderAction } from '../../../settings/header-action'
import { StatusRows } from '../../../settings/settings-parts'
import { SettingsScroll } from '../../../settings/settings-scroll'

const messageOf = (failure: unknown): string =>
  failure instanceof Error ? failure.message : String(failure)

const handleClose = () => router.back()

export default function RoutineFormScreen() {
  const theme = useTheme()
  const { mode, routineId, routine, draft, client, state, reload } = useRoutineForm()
  const inFlight = useRef(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const creating = mode === ERoutineFormMode.Create
  useModalDismissLock(saving)

  const send = async (request: () => Promise<void>) => {
    inFlight.current = true
    setSaving(true)
    setFailure(null)
    try {
      await request()
    } catch (error) {
      setFailure(messageOf(error))
      inFlight.current = false
      setSaving(false)
    }
  }

  const handleCreate = (next: RoutineDraft) => {
    const outcome = routineSaveOf(next)
    if (client === null || !outcome.ok) {
      setFailure(outcome.ok ? null : outcome.reason)
      return
    }
    void send(async () => {
      const created = await client.create({ ...outcome.body, projectId: next.projectId })
      notifyRoutinesChanged()
      router.back()
      router.push(routineDetailRouteOf({ routineId: created.routineId }))
    })
  }

  const handleUpdate = ({ current, next }: { current: Routine; next: RoutineDraft }) => {
    const outcome = routineEditOf({ routine: current, draft: next })
    if (client === null || !outcome.ok) {
      setFailure(outcome.ok ? null : outcome.reason)
      return
    }
    const { update } = outcome
    if (update === null) {
      handleClose()
      return
    }
    void send(async () => {
      await client.update(update)
      notifyRoutinesChanged()
      router.back()
    })
  }

  const handleSave = () => {
    if (draft === null || inFlight.current) return
    if (routineId === null) handleCreate(draft)
    else if (routine !== undefined) handleUpdate({ current: routine, next: draft })
  }

  return (
    <SettingsScroll>
      <Stack.Screen
        options={
          Platform.OS === 'ios'
            ? {
                unstable_headerLeftItems: () => [
                  {
                    type: 'button',
                    label: 'Cancel',
                    accessibilityLabel: 'Cancel',
                    icon: { type: 'sfSymbol', name: 'xmark' },
                    onPress: handleClose,
                    disabled: saving,
                  },
                ],
              }
            : {
                headerLeft: () => (
                  <Button
                    label="Cancel"
                    variant={EButtonVariant.Ghost}
                    size={EButtonSize.Sm}
                    disabled={saving}
                    onPress={handleClose}
                  />
                ),
              }
        }
      />
      <HeaderAction
        label={creating ? 'Create' : 'Save'}
        accessibilityLabel={creating ? 'Create routine' : 'Save routine'}
        symbol="checkmark"
        disabled={saving || draft === null || client === null}
        onPress={handleSave}
      />
      {saving ? (
        <View style={styles.spinner}>
          <Spinner color={theme.primary} size={20} />
        </View>
      ) : null}
      {state === EResourceState.Ready && draft !== null ? null : (
        <StatusRows
          state={state === EResourceState.Ready ? EResourceState.Loading : state}
          onRetry={reload}
          failure={
            creating ? 'Your projects could not be loaded.' : 'This routine could not be loaded.'
          }
        />
      )}
      <RoutineForm failure={failure} />
    </SettingsScroll>
  )
}

const styles = StyleSheet.create({
  spinner: {
    alignItems: 'center',
  },
})
