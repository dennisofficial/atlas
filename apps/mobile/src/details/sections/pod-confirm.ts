import { Alert } from 'react-native'

import { BUSY_RESIZE_TITLE, busyResizeMessageOf } from './pod-model'

export enum EBusyResizeChoice {
  Wait = 'wait',
  Force = 'force',
  Decline = 'decline',
}

export const confirmBusyResize = (args: {
  running: readonly string[]
  detail: string
}): Promise<EBusyResizeChoice> =>
  new Promise((resolve) => {
    const choose = (choice: EBusyResizeChoice) => () => resolve(choice)
    Alert.alert(
      BUSY_RESIZE_TITLE,
      busyResizeMessageOf(args),
      [
        { text: 'Cancel', style: 'cancel', onPress: choose(EBusyResizeChoice.Decline) },
        { text: 'Wait until idle', onPress: choose(EBusyResizeChoice.Wait) },
        { text: 'Force restart', style: 'destructive', onPress: choose(EBusyResizeChoice.Force) },
      ],
      { cancelable: true, onDismiss: choose(EBusyResizeChoice.Decline) },
    )
  })
