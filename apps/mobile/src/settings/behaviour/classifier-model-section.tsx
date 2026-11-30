import {
  type Account,
  classifierAvailabilityIn,
  classifierChanges,
  classifierModelItems,
  classifierModelOf,
  classifierPlanOnlyText,
  classifierSettingsFrom,
  classifierStatusOf,
  classifierSuggestionOf,
  classifierTestLineOf,
  EAccountKind,
  EKeyDialogMode,
  providerIdOf,
} from '@dltech/atlas-client/settings'
import { providerLabelOf } from '@dltech/atlas-core'
import { CardRow, ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router } from 'expo-router'
import { StyleSheet } from 'react-native'

import { ChoiceRow } from '../choice-row'
import { SaveStatus } from '../save-status'
import { ActionRow, NavRow, Section } from '../settings-parts'
import { useSettings } from '../settings-provider'
import { usePendingValue } from '../use-autosave'
import { useClassifierTest } from './classifier-test'
import { useSettingSaver } from './use-setting-saver'

const credentialTextOf = ({
  existingLabel,
  planOnly,
  providerLabel,
}: {
  existingLabel: string | undefined
  planOnly: boolean
  providerLabel: string
}): string => {
  if (existingLabel !== undefined) return `Key: ${existingLabel}`
  if (planOnly) return classifierPlanOnlyText({ providerLabel })
  return `${providerLabel} is not connected.`
}

export const ClassifierModelSection = ({ accounts }: { accounts: readonly Account[] }) => {
  const settings = useSettings()
  const { status, save } = useSettingSaver()
  const test = useClassifierTest()
  const saved = classifierSettingsFrom(settings.values)
  const { shown, hold, release } = usePendingValue(saved.model)
  const availability = classifierAvailabilityIn({ stored: shown, accounts })
  const suggestion = shown === '' ? classifierSuggestionOf(accounts) : undefined
  const model = classifierModelOf(shown)
  const existing = accounts.find(
    (account) => account.provider === model?.provider && account.kind === EAccountKind.ApiKey,
  )
  const planOnly = accounts.some(
    (account) => account.provider === model?.provider && account.kind === EAccountKind.Oauth,
  )
  const providerLabel = model === undefined ? '' : (providerLabelOf(model.provider) ?? '')
  const testLine = classifierTestLineOf(test.line)

  const handlePick = async (next: string) => {
    hold(next)
    if (!(await save(classifierChanges({ saved, draft: { model: next } })))) release()
  }
  const handleKey = () => {
    if (model === undefined) return
    router.push({
      pathname: '/settings/provider-key',
      params: {
        provider: providerIdOf(model.provider),
        accountId: existing?.id,
        mode: existing === undefined ? EKeyDialogMode.Add : EKeyDialogMode.Replace,
      },
    })
  }
  const handleTest = () => void test.run()

  return (
    <Section title="Model" accessory={<SaveStatus status={status} />}>
      <ChoiceRow
        label="Classifier model"
        value={shown}
        options={classifierModelItems()}
        onChange={(next) => void handlePick(next)}
      />
      <CardRow>
        <Text size={ETextRole.Sm} tone={ETextTone.Muted} style={styles.text}>
          {classifierStatusOf(availability).text}
        </Text>
      </CardRow>
      {suggestion === undefined ? null : (
        <ActionRow
          label={`Use ${suggestion.label}`}
          onPress={() => void handlePick(suggestion.ref)}
        />
      )}
      {model === undefined || availability.on ? null : (
        <>
          <CardRow>
            <Text size={ETextRole.Sm} tone={ETextTone.Muted} style={styles.text}>
              {credentialTextOf({ existingLabel: existing?.label, planOnly, providerLabel })}
            </Text>
          </CardRow>
          <ActionRow
            label={existing === undefined ? `Add a ${providerLabel} key` : 'Replace key'}
            onPress={handleKey}
          />
        </>
      )}
      <ActionRow label="Test" loading={test.testing} onPress={handleTest} />
      {testLine === undefined ? null : (
        <CardRow>
          <Text size={ETextRole.Sm} style={styles.text}>
            {testLine}
          </Text>
        </CardRow>
      )}
      <NavRow label="Open Providers" onPress={() => router.push('/settings/providers')} />
    </Section>
  )
}

const styles = StyleSheet.create({
  text: {
    flexShrink: 1,
    paddingVertical: space(0.5),
  },
})
