import { Input } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { RowCopy } from './row-copy'
import { SaveFooter } from './save-footer'

export const TextFieldRow = ({
  label,
  detail,
  saved,
  placeholder,
  onSave,
}: {
  label: string
  detail?: string
  saved: string
  placeholder?: string
  onSave: (next: string) => Promise<unknown>
}) => {
  const [draft, setDraft] = useState(saved)
  const [saving, setSaving] = useState(false)
  const dirty = draft !== saved
  useEffect(() => setDraft(saved), [saved])

  const handleSave = async () => {
    setSaving(true)
    try {
      await onSave(draft)
    } finally {
      setSaving(false)
    }
  }
  const handleDiscard = () => setDraft(saved)

  return (
    <View style={styles.row}>
      <RowCopy label={label} detail={detail} />
      <Input
        accessibilityLabel={label}
        value={draft}
        placeholder={placeholder}
        onChangeText={setDraft}
        autoCapitalize="none"
        autoCorrect={false}
      />
      {dirty ? (
        <SaveFooter saving={saving} onSave={() => void handleSave()} onDiscard={handleDiscard} />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    gap: space(3),
    padding: space(4),
  },
})
