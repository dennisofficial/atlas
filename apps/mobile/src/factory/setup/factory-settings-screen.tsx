import { FACTORY_TURN_OFF_CONFIRM } from '@dltech/atlas-client/factory'
import type { FactoryView } from '@dltech/atlas-protocol'
import { CardList, Spinner, useTheme } from '@dltech/atlas-ui-native'
import { router, Stack } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { alertBacklogFailure } from '../../backlog/backlog-alerts'
import { TabScroll } from '../../layout/tab-scroll'
import { modalCancelOptionsOf } from '../../navigation/modal-cancel'
import { useModalDismissLock } from '../../projects/use-modal-dismiss-lock'
import { notifyRoutinesChanged } from '../../routines/routine-changes'
import { confirmDestructive } from '../../settings/confirm'
import { HeaderAction } from '../../settings/header-action'
import { ActionRow, EActionTone } from '../../settings/settings-parts'
import { EFactoryPage } from '../factory-page-state'
import { FactoryPageStatus } from '../factory-page-status'
import { useFactoryClient } from '../use-factory-client'
import { useFactoryView } from '../use-factory-view'
import { FactorySetupForm } from './factory-setup-form'
import { useFactorySetup } from './use-factory-setup'

const SettingsForm = ({ view }: { view: FactoryView }) => {
  const theme = useTheme()
  const client = useFactoryClient()
  const setup = useFactorySetup(view)
  const [turningOff, setTurningOff] = useState(false)
  const busy = setup.saving || turningOff
  useModalDismissLock(busy)

  const handleSave = async () => {
    if (await setup.turnOn()) router.back()
  }

  const turnOff = async () => {
    if (client === null) return
    setTurningOff(true)
    try {
      await client.turnOff({ projectId: view.projectId })
      notifyRoutinesChanged()
      router.back()
    } catch (error) {
      setTurningOff(false)
      alertBacklogFailure({ title: 'Could not turn off the factory', error })
    }
  }

  const handleTurnOff = () =>
    confirmDestructive({
      title: FACTORY_TURN_OFF_CONFIRM.title,
      message: FACTORY_TURN_OFF_CONFIRM.description,
      confirmLabel: FACTORY_TURN_OFF_CONFIRM.confirmLabel,
      onConfirm: () => void turnOff(),
    })

  return (
    <>
      <Stack.Screen options={modalCancelOptionsOf({ disabled: busy })} />
      <HeaderAction
        label="Save"
        accessibilityLabel="Save factory settings"
        symbol="checkmark"
        disabled={busy || setup.blocker !== null}
        onPress={() => void handleSave()}
      />
      {setup.saving ? (
        <View style={styles.spinner}>
          <Spinner color={theme.primary} size={20} />
        </View>
      ) : null}
      <FactorySetupForm projectId={view.projectId} setup={setup} />
      <CardList>
        <ActionRow
          label="Turn off factory"
          tone={EActionTone.Destructive}
          loading={turningOff}
          onPress={handleTurnOff}
        />
      </CardList>
    </>
  )
}

export const FactorySettingsScreen = ({ projectId }: { projectId: string }) => {
  const factory = useFactoryView(projectId)
  const { view, page } = factory
  return (
    <TabScroll avoidsKeyboard>
      <Stack.Screen options={modalCancelOptionsOf({ disabled: false })} />
      {page === EFactoryPage.Ready && view !== null ? (
        <SettingsForm view={view} />
      ) : (
        <FactoryPageStatus page={page} onRetry={factory.reload} />
      )}
    </TabScroll>
  )
}

const styles = StyleSheet.create({
  spinner: {
    alignItems: 'center',
  },
})
