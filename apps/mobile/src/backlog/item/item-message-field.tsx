import { BACKLOG_NOTE_MAX } from '@dltech/atlas-core'
import { Button, CardRow, EButtonVariant, Input } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

export const ItemMessageField = ({
  label,
  placeholder,
  submitLabel,
  destructive = false,
  sending,
  onSubmit,
}: {
  label: string
  placeholder: string
  submitLabel: string
  destructive?: boolean
  sending: boolean
  onSubmit: (text: string) => void
}) => {
  const [text, setText] = useState('')
  const handleSubmit = () => onSubmit(text.trim())

  return (
    <CardRow>
      <View style={styles.field}>
        <Input
          multiline
          autoFocus
          accessibilityLabel={label}
          placeholder={placeholder}
          value={text}
          onChangeText={setText}
          maxLength={BACKLOG_NOTE_MAX}
          editable={!sending}
        />
        <View style={styles.submit}>
          <Button
            label={submitLabel}
            variant={destructive ? EButtonVariant.Destructive : EButtonVariant.Default}
            disabled={text.trim() === ''}
            loading={sending}
            onPress={handleSubmit}
          />
        </View>
      </View>
    </CardRow>
  )
}

const styles = StyleSheet.create({
  field: {
    flex: 1,
    gap: space(2),
  },
  submit: {
    alignItems: 'flex-end',
  },
})
