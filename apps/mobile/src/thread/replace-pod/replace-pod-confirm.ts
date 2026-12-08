import { Alert, Platform } from 'react-native'

import {
  REPLACE_POD_BODY,
  REPLACE_POD_CANCEL,
  REPLACE_POD_LABEL,
  REPLACE_POD_TITLE,
} from './replace-pod-copy'

export const confirmReplacePod = (onConfirm: () => void): void => {
  if (Platform.OS === 'web') {
    if (window.confirm(`${REPLACE_POD_TITLE} ${REPLACE_POD_BODY}`)) onConfirm()
    return
  }
  Alert.alert(REPLACE_POD_TITLE, REPLACE_POD_BODY, [
    { text: REPLACE_POD_CANCEL, style: 'cancel' },
    { text: REPLACE_POD_LABEL, style: 'destructive', onPress: onConfirm },
  ])
}
