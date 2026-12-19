import type { Agent, TurnResult } from '../types'
import { ETurnStatus } from '@dltech/atlas-agent'
import { noRedaction, type Redact } from '../redact'
import { liveText } from './live-text'
import { APPROVE_ACTION, DENY_ACTION, settleTurn } from './reply'
import { chatThreadIdOf } from './thread-id'
import type {
  ChatAction,
  ChatApprovalRequest,
  ChatAgentHandle,
  ChatAgentOptions,
  ChatMessage,
  ChatThread,
  ChatUser,
} from './types'

type Start = () => Promise<TurnResult>

export const UNAUTHORIZED_TEXT = 'Only the person who started this request can answer its approval.'

const approvalOf = async (args: { agent: Agent; callId: string }): Promise<ChatApprovalRequest> => {
  const rows = await args.agent.history().catch(() => [])
  const requested = rows.findLast(
    (row) => row.type === 'approval-requested' && String(row.callId) === args.callId,
  )
  const called = rows.findLast(
    (row) => row.type === 'tool-called' && String(row.callId) === args.callId,
  )
  return {
    callId: args.callId,
    ...(requested?.type === 'approval-requested' ? { reason: requested.reason } : {}),
    ...(called?.type === 'tool-called' ? { toolName: called.name } : {}),
  }
}

const runTurn = async (args: {
  thread: ChatThread
  agent: Agent
  redact: Redact
  interactive: boolean
  startedBy: ChatUser | undefined
  start: Start
  onPaused: (user: ChatUser | undefined) => void
  onSettled: (paused: boolean) => void
}): Promise<void> => {
  const live = liveText({ agent: args.agent, redact: args.redact })
  const settled = args.start().then(
    (result) => ({ ok: true as const, result }),
    (error: unknown) => {
      live.stop()
      return { ok: false as const, error }
    },
  )
  let paused = false
  try {
    const sent = await args.thread.post(live.stream)
    const outcome = await settled
    if (!outcome.ok) throw outcome.error
    paused = outcome.result.status === ETurnStatus.Paused
    if (paused) args.onPaused(args.startedBy)
    await settleTurn({
      thread: args.thread,
      sent,
      result: outcome.result,
      redact: args.redact,
      streamed: live.streamed(),
      interactive: args.interactive,
    })
  } finally {
    live.stop()
    args.onSettled(paused)
  }
}

const inboxStart = async (args: {
  agent: Agent
  text: string
  messageId: string
}): Promise<TurnResult> => {
  await args.agent.enqueue(args.text, { idempotencyKey: args.messageId })
  return args.agent.resume()
}

export const chatAgent = (options: ChatAgentOptions): ChatAgentHandle => {
  const agents = new Map<string, Promise<Agent>>()
  const claims = new Map<string, string>()
  const busy = new Set<string>()
  const maxAgents = options.maxAgents ?? 100
  const onError =
    options.onError ?? ((error: unknown) => console.error('Chat handler failed', error))

  const threadIdOf = (thread: ChatThread): string => chatThreadIdOf(thread)

  const forget = (threadId: string, agent: Promise<Agent>): void => {
    agents.delete(threadId)
    agent.then((value) => value.close?.()).catch(() => undefined)
  }

  const enforceBound = (keep: string): void => {
    for (const [threadId, agent] of agents) {
      if (agents.size <= maxAgents) return
      if (threadId === keep || busy.has(threadId)) continue
      forget(threadId, agent)
    }
  }

  const remember = (threadId: string, agent: Promise<Agent>): Promise<Agent> => {
    agents.delete(threadId)
    agents.set(threadId, agent)
    enforceBound(threadId)
    return agent
  }

  const agentFor = (thread: ChatThread): Promise<Agent> => {
    const threadId = threadIdOf(thread)
    const cached = agents.get(threadId)
    if (cached !== undefined) return remember(threadId, cached)
    const created = Promise.resolve(options.agent({ threadId }))
    created.catch(() => agents.delete(threadId))
    return remember(threadId, created)
  }

  const redactFor = (agent: Agent): Redact => options.redact ?? agent.redact ?? noRedaction

  const startOf =
    (agent: Agent, text: string, messageId: string): Start =>
    () =>
      options.inbox === true ? inboxStart({ agent, text, messageId }) : agent.send(text)

  const withAgent = async (
    thread: ChatThread,
    run: (agent: Agent, threadId: string) => Promise<void>,
  ): Promise<void> => {
    const threadId = threadIdOf(thread)
    const agent = await agentFor(thread)
    busy.add(threadId)
    try {
      await run(agent, threadId)
    } finally {
      busy.delete(threadId)
    }
  }

  const handleMessage = async (thread: ChatThread, message: ChatMessage): Promise<void> => {
    const text = message.text.trim()
    if (text === '') return
    const user: ChatUser = { userId: message.author.userId, userName: message.author.userName }
    await withAgent(thread, async (agent, threadId) =>
      runTurn({
        thread,
        agent,
        redact: redactFor(agent),
        interactive: options.approvals !== false,
        startedBy: user,
        start: startOf(agent, text, message.id),
        onPaused: (startedBy) => {
          if (startedBy !== undefined) claims.set(threadId, startedBy.userId)
        },
        onSettled: () => undefined,
      }),
    )
  }

  const authorize = async (args: {
    user: ChatUser
    thread: ChatThread
    approval: ChatApprovalRequest
  }): Promise<boolean> => {
    if (options.authorizeApproval !== undefined) return options.authorizeApproval(args)
    return claims.get(threadIdOf(args.thread)) === args.user.userId
  }

  const handleAction = async (event: ChatAction): Promise<void> => {
    const thread = event.thread
    const callId = event.value
    if (thread === null || callId === undefined || callId === '') return
    await withAgent(thread, async (agent, threadId) => {
      const approval = await approvalOf({ agent, callId })
      const user: ChatUser = { userId: event.user.userId, userName: event.user.userName }
      if (!(await authorize({ user, thread, approval }))) {
        await thread.post(UNAUTHORIZED_TEXT)
        return
      }
      await runTurn({
        thread,
        agent,
        redact: redactFor(agent),
        interactive: options.approvals !== false,
        startedBy: user,
        start: () =>
          agent.respondToApproval({ callId, approved: event.actionId === APPROVE_ACTION }),
        onPaused: (startedBy) => {
          if (startedBy === undefined) return
          claims.set(threadId, startedBy.userId)
        },
        onSettled: (paused) => {
          if (!paused) claims.delete(threadId)
        },
      })
    })
  }

  const handleMention = async (thread: ChatThread, message: ChatMessage): Promise<void> => {
    try {
      if (options.subscribe !== false) await thread.subscribe()
      await handleMessage(thread, message)
    } catch (error) {
      onError(error)
    }
  }

  const handleSubscribed = async (thread: ChatThread, message: ChatMessage): Promise<void> => {
    try {
      await handleMessage(thread, message)
    } catch (error) {
      onError(error)
    }
  }

  const handleApproval = async (event: ChatAction): Promise<void> => {
    try {
      await handleAction(event)
    } catch (error) {
      onError(error)
    }
  }

  options.bot.onNewMention(handleMention)
  options.bot.onSubscribedMessage(handleSubscribed)
  if (options.approvals !== false)
    options.bot.onAction([APPROVE_ACTION, DENY_ACTION], handleApproval)

  return { threadIdOf, agentFor }
}
