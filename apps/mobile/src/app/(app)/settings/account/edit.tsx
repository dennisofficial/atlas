import { router } from 'expo-router'
import { useState } from 'react'

import { useAccountApi } from '../../../../settings/account/use-account-api'
import { FieldRow } from '../../../../settings/field-row'
import { FormMessage } from '../../../../settings/form-message'
import { HeaderAction } from '../../../../settings/header-action'
import { Row, Section, StatusRows } from '../../../../settings/settings-parts'
import { SettingsScroll } from '../../../../settings/settings-scroll'
import { useApiResource } from '../../../../settings/use-api-resource'

const EditForm = ({
  initialName,
  email,
  onSave,
}: {
  initialName: string
  email: string
  onSave: (name: string) => Promise<void>
}) => {
  const [draft, setDraft] = useState(initialName)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const trimmed = draft.trim()
  const canSave = trimmed.length > 0 && trimmed !== initialName && !saving

  const handleChange = (value: string) => {
    setDraft(value)
    setFailure(null)
  }

  const handleSave = async () => {
    if (!canSave) return
    setSaving(true)
    setFailure(null)
    try {
      await onSave(trimmed)
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : 'Your name could not be saved.')
      setSaving(false)
    }
  }

  return (
    <>
      <HeaderAction
        label="Save"
        accessibilityLabel="Save name"
        symbol="checkmark"
        disabled={!canSave}
        onPress={() => void handleSave()}
      />
      <Section
        title="Profile"
        description="Your name appears on threads and pull requests. Email is used for sign-in and cannot be changed here."
      >
        <FieldRow
          label="Name"
          value={draft}
          onChangeText={handleChange}
          placeholder="Your name"
          autoCorrect={false}
        />
        <Row label="Email" value={email} />
      </Section>
      {failure === null ? null : <FormMessage error text={failure} />}
    </>
  )
}

export default function AccountEditScreen() {
  const authApi = useAccountApi()
  const { state, data, reload } = useApiResource({
    load: async () => {
      if (authApi === undefined) throw new Error('You are signed out')
      return authApi.getCurrentSession()
    },
    deps: [authApi],
  })

  const handleSave = async (name: string) => {
    if (authApi === undefined) throw new Error('You are signed out')
    await authApi.updateName(name)
    router.back()
  }

  return (
    <SettingsScroll>
      <StatusRows state={state} onRetry={reload} failure="Your account could not be loaded." />
      {data === null ? null : (
        <EditForm
          key={data.user?.name ?? ''}
          initialName={data.user?.name ?? ''}
          email={data.user?.email ?? ''}
          onSave={handleSave}
        />
      )}
    </SettingsScroll>
  )
}
