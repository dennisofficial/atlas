import { EValueSourceState, type IValueSource } from '@dltech/atlas-client/settings'
import {
  Button,
  CardRow,
  EButtonSize,
  EButtonVariant,
  ETextRole,
  ETextTone,
  Text,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { RotateCcw } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

import { useAutosave, usePendingValue } from './use-autosave'
import { SaveStatus } from './save-status'
import { SegmentedChoice } from './segmented-choice'
import { type ISelectOption, SelectRows } from './select-rows'
import { Section } from './settings-parts'
import { SourceLabel } from './source-label'

export enum EChoiceControl {
  Rows = 'rows',
  Segmented = 'segmented',
}

const ControlRows = ({
  kind,
  label,
  value,
  options,
  onChange,
}: {
  kind: EChoiceControl
  label: string
  value: string
  options: readonly ISelectOption[]
  onChange: (value: string) => void
}) =>
  kind === EChoiceControl.Segmented ? (
    <SegmentedChoice label={label} value={value} options={options} onChange={onChange} />
  ) : (
    <SelectRows label={label} value={value} options={options} onChange={onChange} />
  )

export const ChoiceSection = ({
  title,
  description,
  kind,
  options,
  savedKey,
  inheritedKey,
  source,
  onSave,
}: {
  title: string
  description: string
  kind: EChoiceControl
  options: readonly ISelectOption[]
  savedKey: string | null
  inheritedKey: string
  source?: IValueSource
  onSave: (key: string | null) => Promise<unknown>
}) => {
  const { status, run } = useAutosave()
  const { shown, hold, release } = usePendingValue(savedKey)
  const isSet = source?.state === EValueSourceState.Set

  const handleSave = async (key: string | null) => {
    hold(key)
    if (!(await run(() => onSave(key)))) release()
  }
  const handleChange = (key: string) => void handleSave(key)
  const handleOverride = () => void handleSave(inheritedKey)
  const handleReset = () => void handleSave(null)

  const accessory = (
    <View style={styles.accessory}>
      <SaveStatus status={status} />
      {source === undefined ? null : <SourceLabel title={title} source={source} />}
    </View>
  )

  if (shown === null && source !== undefined) {
    return (
      <Section title={title} description={description} accessory={accessory}>
        <CardRow>
          <View style={styles.copy}>
            <Text size={ETextRole.Base} tone={ETextTone.Muted}>
              {source.valueLabel}
            </Text>
            <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
              {source.detail}
            </Text>
          </View>
          <Button
            label="Override"
            variant={EButtonVariant.Outline}
            size={EButtonSize.Sm}
            onPress={handleOverride}
          />
        </CardRow>
      </Section>
    )
  }

  return (
    <Section title={title} description={description} accessory={accessory}>
      <ControlRows
        kind={kind}
        label={title}
        value={shown ?? inheritedKey}
        options={options}
        onChange={handleChange}
      />
      {isSet && source !== undefined ? (
        <CardRow>
          <Text size={ETextRole.Xs} tone={ETextTone.Muted} style={styles.copy}>
            {source.detail}
          </Text>
          <Button
            label="Reset"
            icon={RotateCcw}
            variant={EButtonVariant.Ghost}
            size={EButtonSize.Sm}
            onPress={handleReset}
          />
        </CardRow>
      ) : null}
    </Section>
  )
}

const styles = StyleSheet.create({
  accessory: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
  },
  copy: {
    flexShrink: 1,
    gap: space(0.5),
  },
})
