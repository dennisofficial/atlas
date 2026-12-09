import {
  type RoutineDraft,
  type RoutineModelChoice,
  UNSET_ROUTINE_MODEL,
} from '@dltech/atlas-client/routines'
import { CardRow } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { StyleSheet, View } from 'react-native'
import { z } from 'zod'

import { EffortSelect } from '../../composer/effort-select'
import { FastToggle } from '../../composer/model-controls'
import { effortChoicesOf, type IModelSelection } from '../../composer/model-options'
import { ModelSelect } from '../../composer/model-picker'
import { useModels } from '../../composer/use-models'
import { useSettings } from '../../settings/settings-provider'
import { Section } from '../../settings/settings-parts'
import { SwitchRow } from '../../settings/switch-row'
import {
  modelSelectionOfChoice,
  personalModelChoiceOf,
  routineModelChoiceOf,
} from './routine-model-choice'

const ACCOUNT_DEFAULT_NOTE =
  'Account default follows your model setting at the moment each run starts.'

export const RoutineModelSection = ({
  model,
  patch,
}: {
  model: RoutineModelChoice
  patch: (changes: Partial<RoutineDraft>) => void
}) => {
  const { models, ready } = useModels()
  const settings = useSettings()
  const usesDefault = model.id === ''
  const selection = modelSelectionOfChoice({ models, choice: model })
  const efforts = effortChoicesOf(selection)

  const handleDefaultChange = (next: boolean) => {
    if (next) {
      patch({ model: UNSET_ROUTINE_MODEL })
      return
    }
    const personal = personalModelChoiceOf({
      models,
      personalId: settings.read({ key: 'model.id', schema: z.string() }),
      personalEffort: settings.read({ key: 'model.effort', schema: z.string() }),
      personalFast: settings.read({ key: 'model.fast', schema: z.boolean() }),
    })
    if (personal !== null) patch({ model: personal })
  }
  const handleSelect = (next: IModelSelection) => patch({ model: routineModelChoiceOf(next) })
  const handleEffort = (effort: string) => patch({ model: { ...model, effort } })
  const handleFast = (fast: boolean) => patch({ model: { ...model, fast } })

  return (
    <Section title="Model" description={ACCOUNT_DEFAULT_NOTE}>
      <SwitchRow
        label="Account default"
        value={usesDefault}
        disabled={!ready || models.length === 0}
        onValueChange={handleDefaultChange}
      />
      {usesDefault ? null : (
        <CardRow>
          <View style={styles.controls}>
            <ModelSelect models={models} selection={selection} onSelect={handleSelect} />
            {selection === null || efforts.length === 0 ? null : (
              <EffortSelect selection={selection} onChange={handleEffort} />
            )}
            {selection?.model.fast === true ? (
              <FastToggle selection={selection} onToggle={handleFast} />
            ) : null}
          </View>
        </CardRow>
      )}
    </Section>
  )
}

const styles = StyleSheet.create({
  controls: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space(2),
  },
})
