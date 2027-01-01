import { BACKLOG_NOTE_MAX } from '@dltech/atlas-core'
import { Button, EButtonVariant, Input } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { StyleSheet, View } from 'react-native'

export const SEND_ANSWER_LABEL = 'Send answer'

export const OwnWords = ({
  text,
  ready,
  sending,
  onChangeText,
  onCancel,
  onSend,
}: {
  text: string
  ready: boolean
  sending: boolean
  onChangeText: (text: string) => void
  onCancel: () => void
  onSend: () => void
}) => (
  <View style={styles.words}>
    <Input
      multiline
      autoFocus={text === ''}
      accessibilityLabel="Your answer in your own words"
      placeholder="Answer in your own words"
      value={text}
      onChangeText={onChangeText}
      maxLength={BACKLOG_NOTE_MAX}
      editable={!sending}
    />
    <View style={styles.actions}>
      <Button label="Cancel" variant={EButtonVariant.Ghost} disabled={sending} onPress={onCancel} />
      <Button label={SEND_ANSWER_LABEL} disabled={!ready} loading={sending} onPress={onSend} />
    </View>
  </View>
)

const styles = StyleSheet.create({
  words: {
    gap: space(2),
  },
  actions: {
    flexDirection: 'row',
    gap: space(2),
    justifyContent: 'flex-end',
  },
})
