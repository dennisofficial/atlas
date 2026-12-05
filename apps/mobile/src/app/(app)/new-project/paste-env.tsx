import { parseEnvLines } from '@dltech/atlas-client/settings'
import { router } from 'expo-router'
import { useState } from 'react'

import { pasteEnvErrorOf } from '../../../projects/new-project-flow'
import { useNewProject } from '../../../projects/new-project-provider'
import { FieldRow } from '../../../settings/field-row'
import { FormMessage } from '../../../settings/form-message'
import { HeaderAction } from '../../../settings/header-action'
import { Section } from '../../../settings/settings-parts'
import { SettingsScroll } from '../../../settings/settings-scroll'

export default function NewProjectPasteEnvScreen() {
  const { draft, patch } = useNewProject()
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)

  const handleChange = (next: string) => {
    setText(next)
    setError(null)
  }
  const handleAdd = () => {
    const { pairs, invalid } = parseEnvLines(text)
    const failure = pasteEnvErrorOf(invalid)
    if (failure !== null) {
      setError(failure)
      return
    }
    patch({ secrets: [...draft.secrets, ...pairs] })
    router.back()
  }

  return (
    <SettingsScroll>
      <HeaderAction
        label="Add"
        accessibilityLabel="Add values"
        symbol="checkmark"
        disabled={text.trim() === ''}
        onPress={handleAdd}
      />
      <Section>
        <FieldRow
          label="Paste NAME=value lines"
          hint="Blank lines and # comments are ignored."
          value={text}
          onChangeText={handleChange}
          multiline
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          placeholder={'API_KEY=…\nDATABASE_URL=…'}
        />
      </Section>
      {error === null ? null : <FormMessage error text={error} />}
    </SettingsScroll>
  )
}
