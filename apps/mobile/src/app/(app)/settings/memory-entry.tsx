import {
  EMemoryScope,
  type EMemoryType,
  MEMORY_MAX_BODY_CHARS,
  MEMORY_MAX_DESCRIPTION_CHARS,
  MEMORY_TYPE_LABELS,
  MEMORY_TYPE_OPTIONS,
  formatMemoryDate,
  type MemoryEntry,
  type MemoryKey,
} from '@dltech/atlas-client/settings'
import {
  Button,
  EButtonSize,
  EButtonVariant,
  ETextRole,
  Markdown,
  Text,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { useAuth } from '../../../auth/auth-provider'
import { copyCode } from '../../../clipboard/copy-code'
import { ChoiceRow } from '../../../settings/choice-row'
import { confirmAction } from '../../../settings/confirm-action'
import { deleteMemoryEntry, loadMemoryEntry, saveMemoryEntry } from '../../../settings/memory-api'
import { FieldRow } from '../../../settings/field-row'
import { FormMessage } from '../../../settings/form-message'
import { HeaderAction } from '../../../settings/header-action'
import { ActionRow, EActionTone, Row, Section, StatusRows } from '../../../settings/settings-parts'
import { SettingsScroll } from '../../../settings/settings-scroll'
import { useApiResource } from '../../../settings/use-api-resource'

const scopeOf = (value: string): EMemoryScope =>
  Object.values(EMemoryScope).find((candidate) => candidate === value) ?? EMemoryScope.Global

const optionalOf = (value: string | undefined): string | null =>
  value === undefined || value === '' ? null : value

const CloseButton = () => (
  <Button
    label="Close"
    variant={EButtonVariant.Ghost}
    size={EButtonSize.Sm}
    onPress={() => router.back()}
  />
)

const MemoryEditor = ({
  entry,
  memoryKey,
  onSaved,
}: {
  entry: MemoryEntry
  memoryKey: MemoryKey
  onSaved: () => void
}) => {
  const { api } = useAuth()
  const [description, setDescription] = useState(entry.description)
  const [type, setType] = useState<EMemoryType>(entry.type)
  const [body, setBody] = useState(entry.body)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const dirty = description !== entry.description || type !== entry.type || body !== entry.body

  const handleSave = async () => {
    if (api === undefined || !dirty || saving) return
    setSaving(true)
    setFailure(null)
    try {
      await saveMemoryEntry({ api, key: memoryKey, description, type, body })
      onSaved()
    } catch {
      setFailure('This memory could not be saved. Reload and try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <HeaderAction
        label="Save"
        accessibilityLabel="Save memory"
        symbol="checkmark"
        disabled={!dirty || saving}
        onPress={() => void handleSave()}
      />
      <Section title="Memory">
        <FieldRow
          label="Description"
          value={description}
          onChangeText={setDescription}
          multiline
          maxLength={MEMORY_MAX_DESCRIPTION_CHARS}
          hint={`${description.length} / ${MEMORY_MAX_DESCRIPTION_CHARS}`}
        />
        <ChoiceRow
          label="Type"
          value={type}
          options={MEMORY_TYPE_OPTIONS}
          onChange={(next: EMemoryType) => setType(next)}
        />
        <FieldRow
          label="Body"
          value={body}
          onChangeText={setBody}
          multiline
          maxLength={MEMORY_MAX_BODY_CHARS}
          style={styles.body}
          hint={`${body.length} / ${MEMORY_MAX_BODY_CHARS}`}
        />
      </Section>
      {failure === null ? null : <FormMessage error text={failure} />}
    </>
  )
}

const MemoryReader = ({
  entry,
  memoryKey,
  onEdit,
}: {
  entry: MemoryEntry
  memoryKey: MemoryKey
  onEdit: () => void
}) => {
  const { api } = useAuth()

  const handleDelete = () => {
    confirmAction({
      title: `Delete ${entry.name}?`,
      message: 'The agent stops seeing this memory in new threads. This cannot be undone.',
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: () => {
        if (api === undefined) return
        void deleteMemoryEntry({ api, key: memoryKey }).then(
          () => router.back(),
          () => undefined,
        )
      },
    })
  }

  return (
    <>
      <HeaderAction
        label="Edit"
        accessibilityLabel="Edit memory"
        symbol="pencil"
        onPress={onEdit}
      />
      <Section title="Memory">
        <Row label="Type" value={MEMORY_TYPE_LABELS[entry.type]} />
        <Row label="Name" value={entry.name} mono />
        <Row label="Revision" value={String(entry.revision)} />
        <Row label="Updated" value={formatMemoryDate(entry.updatedAt)} />
      </Section>
      <Section title="Description">
        <Text size={ETextRole.Sm} style={styles.padded}>
          {entry.description}
        </Text>
      </Section>
      {entry.body.trim() === '' ? null : (
        <Section title="Body">
          <View style={styles.padded}>
            <Markdown value={entry.body} selectable onCopyCode={copyCode} />
          </View>
        </Section>
      )}
      <Section>
        <ActionRow label="Delete" tone={EActionTone.Destructive} onPress={handleDelete} />
      </Section>
    </>
  )
}

export default function MemoryEntryScreen() {
  const { api } = useAuth()
  const params = useLocalSearchParams<{
    mode?: string
    scope?: string
    name?: string
    project?: string
    groupId?: string
  }>()
  const name = params.name ?? ''
  const scope = scopeOf(params.scope ?? '')
  const project = optionalOf(params.project)
  const groupId = optionalOf(params.groupId)
  const [editing, setEditing] = useState(params.mode === 'edit')
  const memoryKey: MemoryKey = { scope, project, groupId, name }
  const { state, data, reload } = useApiResource({
    load: () =>
      api === undefined || name === ''
        ? Promise.resolve(null)
        : loadMemoryEntry({ api, key: memoryKey }).catch(() => null),
    deps: [api, name, scope, project, groupId],
  })

  return (
    <SettingsScroll>
      <Stack.Screen options={{ headerLeft: () => <CloseButton /> }} />
      <StatusRows state={state} onRetry={reload} failure="This memory could not be loaded." />
      {data === null ? null : editing ? (
        <MemoryEditor
          key={data.name}
          entry={data}
          memoryKey={memoryKey}
          onSaved={() => setEditing(false)}
        />
      ) : (
        <MemoryReader
          key={data.name}
          entry={data}
          memoryKey={memoryKey}
          onEdit={() => setEditing(true)}
        />
      )}
    </SettingsScroll>
  )
}

const styles = StyleSheet.create({
  body: {
    minHeight: 220,
  },
  padded: {
    paddingHorizontal: space(4),
    paddingVertical: space(2),
  },
})
