import { projectSecretsErrorOf, SECRET_NAME_FORMAT_MESSAGE } from '@dltech/atlas-client/settings'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'

import { indexParamOf, withItemAt, withoutItemAt } from '../../../projects/new-project-flow'
import { useNewProject } from '../../../projects/new-project-provider'
import { FieldRow } from '../../../settings/field-row'
import { FormMessage } from '../../../settings/form-message'
import { HeaderAction } from '../../../settings/header-action'
import { ActionRow, EActionTone, Section } from '../../../settings/settings-parts'
import { SettingsScroll } from '../../../settings/settings-scroll'
import { SwitchRow } from '../../../settings/switch-row'

export default function NewProjectSecretScreen() {
  const { draft, patch } = useNewProject()
  const params = useLocalSearchParams<{ index?: string }>()
  const parsed = indexParamOf(params.index)
  const existing = parsed === null ? undefined : draft.secrets[parsed]
  const index = existing === undefined ? null : parsed
  const [name, setName] = useState(existing?.name ?? '')
  const [value, setValue] = useState(existing?.value ?? '')
  const [revealed, setRevealed] = useState(false)
  const next = withItemAt({ items: draft.secrets, index, item: { name, value } })
  const error = name === '' && value === '' ? null : projectSecretsErrorOf(next)
  const nameFormatError = error === SECRET_NAME_FORMAT_MESSAGE

  const handleDone = () => {
    if (error !== null || name === '') return
    patch({ secrets: next })
    router.back()
  }
  const handleRemove = () => {
    if (index === null) return
    patch({ secrets: withoutItemAt({ items: draft.secrets, index }) })
    router.back()
  }

  return (
    <SettingsScroll>
      <HeaderAction
        label="Done"
        accessibilityLabel="Save value"
        symbol="checkmark"
        disabled={error !== null || name === ''}
        onPress={handleDone}
      />
      <Section description="Encrypted and available to threads in this project.">
        <FieldRow
          label="Name"
          placeholder="API_KEY"
          value={name}
          onChangeText={setName}
          autoCapitalize="characters"
          autoCorrect={false}
          autoFocus={index === null}
          hint={nameFormatError ? undefined : SECRET_NAME_FORMAT_MESSAGE}
          error={nameFormatError ? SECRET_NAME_FORMAT_MESSAGE : undefined}
        />
        <FieldRow
          label="Value"
          value={value}
          onChangeText={setValue}
          secureTextEntry={!revealed}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <SwitchRow label="Show value" value={revealed} onValueChange={setRevealed} />
      </Section>
      {error === null || nameFormatError ? null : <FormMessage error text={error} />}
      {index === null ? null : (
        <Section>
          <ActionRow label="Remove" tone={EActionTone.Destructive} onPress={handleRemove} />
        </Section>
      )}
    </SettingsScroll>
  )
}
