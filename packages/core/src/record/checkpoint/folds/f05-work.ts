import { EPendingWork, type PendingWork } from '../../../notify/pending-work'
import { recordsLifecycle } from '../../../events/notice-stage'
import { shellKey } from '../../../shells/lifecycle'
import { ESubscriptionStatus } from '../../../subscriptions/subscription'
import type { RecordEvent } from '../../event'

export type OpenLifecycle = { id: string; scope: string; key: string; since: string }

export type OpenSubscription = { id: string; createdAt: string; status: ESubscriptionStatus }

export type WorkFold = {
  shells: readonly OpenLifecycle[]
  agents: readonly OpenLifecycle[]
  subscriptions: readonly OpenSubscription[]
}

export const initial: WorkFold = { shells: [], agents: [], subscriptions: [] }

const settled = (args: {
  open: readonly OpenLifecycle[]
  id: string
  scope: string
}): readonly OpenLifecycle[] => {
  const index = args.open.findIndex(
    (lifecycle) => lifecycle.id === args.id && lifecycle.scope === args.scope,
  )
  return index < 0 ? args.open : args.open.filter((_, at) => at !== index)
}

const stepSubscription = (
  subscriptions: readonly OpenSubscription[],
  event: RecordEvent,
): readonly OpenSubscription[] => {
  if (event.type === 'subscription-created') {
    const created = {
      id: event.subscriptionId,
      createdAt: event.at,
      status: ESubscriptionStatus.Active,
    }
    const index = subscriptions.findIndex((subscription) => subscription.id === created.id)
    if (index < 0) return [...subscriptions, created]
    return subscriptions.map((subscription, at) => (at === index ? created : subscription))
  }
  if (event.type === 'subscription-changed') {
    return subscriptions.map((subscription) =>
      subscription.id === event.subscriptionId
        ? { ...subscription, status: event.status }
        : subscription,
    )
  }
  if (event.type === 'subscription-ended') {
    return subscriptions.filter((subscription) => subscription.id !== event.subscriptionId)
  }
  return subscriptions
}

export const step = (state: WorkFold, event: RecordEvent): WorkFold => {
  switch (event.type) {
    case 'background-shell-started':
      return {
        ...state,
        shells: [
          ...state.shells,
          {
            id: event.shellId,
            scope: event.bootId ?? '',
            key: shellKey(event),
            since: event.at,
          },
        ],
      }
    case 'background-shell-ended':
      if (!recordsLifecycle(event)) return state
      return {
        ...state,
        shells: settled({ open: state.shells, id: event.shellId, scope: event.bootId ?? '' }),
      }
    case 'agent-spawned':
    case 'agent-restarted':
      return {
        ...state,
        agents: [
          ...state.agents,
          { id: event.agentId, scope: event.agentId, key: event.agentId, since: event.at },
        ],
      }
    case 'agent-ended':
      if (!recordsLifecycle(event)) return state
      return {
        ...state,
        agents: settled({ open: state.agents, id: event.agentId, scope: event.agentId }),
      }
    case 'subscription-created':
    case 'subscription-changed':
    case 'subscription-ended':
      return { ...state, subscriptions: stepSubscription(state.subscriptions, event) }
    default:
      return state
  }
}

const workOf = (args: { kind: EPendingWork; open: readonly OpenLifecycle[] }): PendingWork[] =>
  args.open.map((lifecycle) => ({
    kind: args.kind,
    key: lifecycle.key,
    since: lifecycle.since,
  }))

export const pendingWorkOfFold = (fold: WorkFold): readonly PendingWork[] => {
  const pending: PendingWork[] = []
  const sources: PendingWork[] = [
    ...workOf({ kind: EPendingWork.Shell, open: fold.shells }),
    ...workOf({ kind: EPendingWork.Agent, open: fold.agents }),
    ...fold.subscriptions
      .filter((subscription) => subscription.status === ESubscriptionStatus.Active)
      .map((subscription) => ({
        kind: EPendingWork.Subscription,
        key: subscription.id,
        since: subscription.createdAt,
      })),
  ]
  for (const work of sources) {
    const known = pending.some((kept) => kept.kind === work.kind && kept.key === work.key)
    if (!known) pending.push(work)
  }
  return pending
}
