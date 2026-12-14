import { ESpeechFailure } from '@dltech/atlas-client/speech'

export interface ISpeechFailureAction {
  text: string
  opensGatewayKey: boolean
}

export interface ISpeechFailureNotice {
  title: string
  message: string
  actions: readonly ISpeechFailureAction[]
}

const UNAVAILABLE_MESSAGE = 'Playback kept failing, so read aloud stopped. Try again.'

const bodyOf = (message: string): string =>
  message.trim().length === 0 ? UNAVAILABLE_MESSAGE : message

export const speechFailureNoticeOf = ({
  failure,
  message,
}: {
  failure: ESpeechFailure
  message: string
}): ISpeechFailureNotice => {
  if (failure === ESpeechFailure.NeedsGatewayKey) {
    return {
      title: 'Read aloud needs a gateway key',
      message: bodyOf(message),
      actions: [
        { text: 'Add Key', opensGatewayKey: true },
        { text: 'Cancel', opensGatewayKey: false },
      ],
    }
  }
  return {
    title: 'Read aloud stopped',
    message: bodyOf(message),
    actions: [{ text: 'OK', opensGatewayKey: false }],
  }
}
