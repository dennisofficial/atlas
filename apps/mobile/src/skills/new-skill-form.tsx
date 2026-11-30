import { skillNameIsValid, type SkillScopeTarget } from '@dltech/atlas-client/settings'
import { router } from 'expo-router'
import { useState } from 'react'

import { useAuth } from '../auth/auth-provider'
import { FieldRow } from '../settings/field-row'
import { FormMessage } from '../settings/form-message'
import { HeaderAction } from '../settings/header-action'
import { Section } from '../settings/settings-parts'
import { SettingsScroll } from '../settings/settings-scroll'
import { useSkills } from './use-skills'

export const NewSkillForm = ({ target }: { target: SkillScopeTarget }) => {
  const { api } = useAuth()
  const { create } = useSkills({ api, target })
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const valid = skillNameIsValid({ name })

  const handleCreate = async () => {
    if (!valid || busy) return
    setBusy(true)
    setFailure(null)
    try {
      await create({ name })
      router.back()
    } catch {
      setFailure('The skill could not be created.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SettingsScroll>
      <HeaderAction
        label="Create"
        accessibilityLabel="Create skill"
        symbol="checkmark"
        disabled={!valid || busy}
        onPress={() => void handleCreate()}
      />
      <Section
        title="Skill"
        description="Creates an empty folder with a bare SKILL.md. No template, you write the skill."
      >
        <FieldRow
          label="Name"
          value={name}
          onChangeText={setName}
          placeholder="my-skill"
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          hint="Lowercase letters, digits and dashes. A same-named skill in the repository overrides this one in sessions."
        />
      </Section>
      {failure === null ? null : <FormMessage error text={failure} />}
    </SettingsScroll>
  )
}
