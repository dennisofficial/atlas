import type { ApiClient } from '@dltech/atlas-api-router'
import type { CommandOutputInput } from '@dltech/atlas-protocol'

type THandlers = { onData(value: unknown): void }

type TSubscription = { input: CommandOutputInput; handlers: THandlers; closed: boolean }

export const commandOutputFake = () => {
  const subscriptions: TSubscription[] = []
  const subscribe = (input: CommandOutputInput, handlers: THandlers) => {
    const subscription = { input, handlers, closed: false }
    subscriptions.push(subscription)
    return {
      unsubscribe: () => {
        subscription.closed = true
      },
    }
  }
  return {
    subscriptions,
    api: { commandOutput: { watch: { subscribe } } } as unknown as ApiClient,
    print: (text: string) =>
      subscriptions.at(-1)?.handlers.onData({ epoch: 1, source: 'source_1', offset: 0, text }),
    reset: () => {
      subscriptions.length = 0
    },
  }
}
