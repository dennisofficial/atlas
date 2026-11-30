import { GROUP_DESCRIPTION, groupNameProblem } from '@dltech/atlas-client/settings'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'

import { useAuth } from '../../../auth/auth-provider'
import { saveGroup } from '../../../groups/use-groups'
import { FieldRow } from '../../../settings/field-row'
import { FormMessage } from '../../../settings/form-message'
import { HeaderAction } from '../../../settings/header-action'
import { Section } from '../../../settings/settings-parts'
import { SettingsScroll } from '../../../settings/settings-scroll'

export default function GroupFormScreen() {
  const { api } = useAuth()
  const { groupId, name: initialName } = useLocalSearchParams<{
    groupId?: string
    name?: string
  }>()
  const [name, setName] = useState(initialName ?? '')
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const problem = groupNameProblem({ name })
  const renaming = groupId !== undefined

  const handleSave = async () => {
    if (api === undefined || problem !== null || saving) return
    setSaving(true)
    setFailure(null)
    try {
      await saveGroup({ api, groupId, name: name.trim() })
      router.back()
    } catch {
      setFailure('The group could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <SettingsScroll>
      <Stack.Screen options={{ title: renaming ? 'Rename group' : 'New group' }} />
      <HeaderAction
        label={renaming ? 'Save' : 'Create'}
        accessibilityLabel={renaming ? 'Save group' : 'Create group'}
        symbol="checkmark"
        disabled={problem !== null || saving}
        onPress={() => void handleSave()}
      />
      <Section title="Group" description={GROUP_DESCRIPTION}>
        <FieldRow
          label="Name"
          value={name}
          onChangeText={setName}
          placeholder="Comp AI"
          autoFocus
        />
      </Section>
      {name === '' || problem === null ? null : <FormMessage error text={problem} />}
      {failure === null ? null : <FormMessage error text={failure} />}
    </SettingsScroll>
  )
}
