import { Alert, Platform } from 'react-native'

import type { TAskRenameName } from './rename-prompt'

export const askRenameName: TAskRenameName = ({ prompt, answered }) => {
  if (Platform.OS === 'ios') {
    Alert.prompt(
      prompt.title,
      undefined,
      [
        { text: prompt.cancelLabel, style: 'cancel', onPress: () => answered(null) },
        { text: prompt.saveLabel, isPreferred: true, onPress: (name) => answered(name ?? '') },
      ],
      'plain-text',
      prompt.defaultValue,
    )
    return
  }
  if (Platform.OS === 'web') {
    answered(window.prompt(prompt.title, prompt.defaultValue))
    return
  }
  answered(null)
}
