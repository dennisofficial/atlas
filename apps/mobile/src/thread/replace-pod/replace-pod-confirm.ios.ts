import { ActionSheetIOS } from 'react-native'

import {
  REPLACE_POD_BODY,
  REPLACE_POD_CANCEL,
  REPLACE_POD_LABEL,
  REPLACE_POD_TITLE,
} from './replace-pod-copy'

export const confirmReplacePod = (onConfirm: () => void): void => {
  ActionSheetIOS.showActionSheetWithOptions(
    {
      title: REPLACE_POD_TITLE,
      message: REPLACE_POD_BODY,
      options: [REPLACE_POD_LABEL, REPLACE_POD_CANCEL],
      destructiveButtonIndex: 0,
      cancelButtonIndex: 1,
    },
    (index) => {
      if (index === 0) onConfirm()
    },
  )
}
