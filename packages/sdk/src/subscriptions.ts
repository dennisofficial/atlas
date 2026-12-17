import { ELane, type ToolOutcome } from '@dltech/atlas-core'
import { SubscriptionTool, type Plugin } from '@dltech/atlas-plugin-sdk'

import { defineSdkPlugin } from './define-plugin'
import type { SdkPodContext } from './plugins'

export type SubscriptionNotice = {
  text: string
  done?: boolean
}

export type SubscriptionAdapter = {
  provider: string
  description: string
  subscribe(args: {
    target: string
    cwd: string
    threadId: string
    signal: AbortSignal
    emit: (notice: SubscriptionNotice) => void
  }): void | Promise<void>
}

export type SubscriptionsPluginOptions = {
  adapters: readonly SubscriptionAdapter[]
  onError?: (error: unknown) => void
}

export type SubscriptionsPlugin = Plugin & { close(): Promise<void> }

type Watch = {
  id: string
  provider: string
  target: string
  label: string
  controller: AbortController
}

const subscribed = (args: { watch: Watch; existed: boolean }): ToolOutcome => {
  const { id, label, controller } = args.watch
  const status = args.existed ? 'Already subscribed to' : 'Subscribed to'
  const ended = controller.signal.aborted
    ? ' Its final notice arrived and the subscription ended.'
    : ''
  return {
    ok: true,
    output: { subscriptionId: id, existed: args.existed },
    modelText: `${status} ${label} (id ${id}).${ended}`,
  }
}

const adaptersOf = (adapters: readonly SubscriptionAdapter[]) => {
  const byProvider = new Map<string, SubscriptionAdapter>()
  for (const adapter of adapters) {
    const { provider } = adapter
    if (!/^[a-zA-Z0-9._-]+$/.test(provider)) throw new Error(`Invalid provider: ${provider}`)
    if (byProvider.has(provider)) throw new Error(`Duplicate provider: ${provider}`)
    byProvider.set(provider, adapter)
  }
  if (!byProvider.size) throw new Error('Provide at least one subscription adapter')
  return byProvider
}

export const subscriptionsPlugin = (options: SubscriptionsPluginOptions): SubscriptionsPlugin => {
  const adapters = adaptersOf(options.adapters)
  const providers = [...adapters.values()].map((a) => `${a.provider}: ${a.description}`).join('\n')
  const onError =
    options.onError ?? ((error: unknown) => console.error('Subscription delivery failed', error))
  const active = new Set<AbortController>()
  let closed = false

  const tools = ({ sessionId, deliver }: SdkPodContext) => {
    if (!deliver) throw new Error('Subscriptions require an SDK agent')
    const watches = new Map<string, Watch>()
    const tool = new SubscriptionTool({
      description: [
        'Subscribe to an external event source to receive notices. Use action subscribe with provider and target, unsubscribe with subscriptionId, or list.',
        'A repeat subscription to the same target returns the existing id. A final notice ends the subscription.',
        providers,
      ].join('\n'),
      list: async () => {
        const subscriptions = [...watches.values()].map(({ id, label, provider, target }) => ({
          id,
          label,
          provider,
          target,
        }))
        const lines = subscriptions.map(({ id, label }) => `${id}  ${label}`)
        return {
          ok: true,
          output: { subscriptions },
          modelText: `${lines.join('\n') || 'No active subscriptions.'}\n\nProviders:\n${providers}`,
        }
      },
      unsubscribe: async ({ subscriptionId }) => {
        const watch = watches.get(subscriptionId)
        if (!watch) return { ok: false, reason: `No subscription with id ${subscriptionId}` }
        watch.controller.abort()
        return {
          ok: true,
          output: { subscriptionId },
          modelText: `Unsubscribed from ${watch.label}.`,
        }
      },
      subscribe: async ({ provider, target, cwd, signal }) => {
        if (closed) return { ok: false, reason: 'Subscriptions closed' }
        const adapter = adapters.get(provider)
        if (!adapter)
          return { ok: false, reason: `Unknown provider "${provider}". Providers:\n${providers}` }
        for (const watch of watches.values()) {
          if (provider === watch.provider && target === watch.target)
            return subscribed({ watch, existed: true })
        }
        signal.throwIfAborted()
        const watch: Watch = {
          id: crypto.randomUUID(),
          provider,
          target,
          label: target ? `${provider}: ${target}` : provider,
          controller: new AbortController(),
        }
        active.add(watch.controller)
        watches.set(watch.id, watch)
        const handleEnd = () => {
          watches.delete(watch.id)
          active.delete(watch.controller)
        }
        watch.controller.signal.addEventListener('abort', handleEnd, { once: true })
        const handleAbort = () => watch.controller.abort()
        signal.addEventListener('abort', handleAbort, { once: true })
        const emit = ({ text, done }: SubscriptionNotice): void => {
          if (watch.controller.signal.aborted || closed) return
          if (done) watch.controller.abort()
          void deliver({ lane: ELane.Notice, from: provider, text }).catch(onError)
        }
        try {
          await adapter.subscribe({
            target,
            cwd,
            threadId: sessionId,
            signal: watch.controller.signal,
            emit,
          })
          signal.throwIfAborted()
          if (closed) return { ok: false, reason: 'Subscriptions closed' }
          return subscribed({ watch, existed: false })
        } catch (error) {
          watch.controller.abort()
          return { ok: false, reason: error instanceof Error ? error.message : String(error) }
        } finally {
          signal.removeEventListener('abort', handleAbort)
        }
      },
    })
    return [tool]
  }
  return {
    ...defineSdkPlugin({ name: 'subscriptions', tools }),
    close: async () => {
      closed = true
      for (const controller of active) controller.abort()
    },
  }
}
