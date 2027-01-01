import type { FactoryView } from '@dltech/atlas-protocol'
import {
  Button,
  EButtonVariant,
  EFontWeight,
  ETextRole,
  ETextTone,
  Text,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { Check } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

import { FactorySetupForm } from './factory-setup-form'
import { useFactorySetup } from './use-factory-setup'

export const FACTORY_KEPT_NOTE =
  'This factory is off. Its jobs, folders, backlogs and KPIs are kept.'

export const FactorySetup = ({ view, onDismiss }: { view: FactoryView; onDismiss: () => void }) => {
  const setup = useFactorySetup(view)
  const off = view.factory !== null

  return (
    <>
      <View style={styles.heading}>
        <Text size={ETextRole.Lg} weight={EFontWeight.Semibold} accessibilityRole="header">
          {`Set up Factory for ${view.projectName}`}
        </Text>
        <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
          Each job opens small PRs on its own schedule.
        </Text>
        {off ? (
          <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
            {FACTORY_KEPT_NOTE}
          </Text>
        ) : null}
      </View>
      <FactorySetupForm projectId={view.projectId} setup={setup} />
      <View style={styles.actions}>
        <Button label="Not now" variant={EButtonVariant.Ghost} onPress={onDismiss} />
        <Button
          label="Turn on factory"
          icon={Check}
          disabled={setup.blocker !== null}
          loading={setup.saving}
          onPress={() => void setup.turnOn()}
        />
      </View>
    </>
  )
}

const styles = StyleSheet.create({
  heading: {
    gap: space(1),
    paddingHorizontal: space(1),
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space(2),
    justifyContent: 'flex-end',
  },
})
