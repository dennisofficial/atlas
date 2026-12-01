import type { SessionSubscribeInput, SessionUnsubscribeInput } from '@dltech/atlas-protocol'
import type { BellCommand } from '@dltech/atlas-session-details'

export type BellApi = {
  subscribe: (input: SessionSubscribeInput) => Promise<unknown>
  unsubscribe: (input: SessionUnsubscribeInput) => Promise<unknown>
}

export const BELL_FAILED_TEXT = 'Could not update the subscription. Try again.'

export const runBellCommand = async (args: {
  api: BellApi
  sessionId: string
  command: BellCommand
}): Promise<void> => {
  const { api, sessionId, command } = args
  if (command.name === 'subscribe') {
    await api.subscribe({ sessionId, provider: command.provider, target: command.target })
    return
  }
  await api.unsubscribe({ sessionId, subscriptionId: command.subscriptionId })
}
