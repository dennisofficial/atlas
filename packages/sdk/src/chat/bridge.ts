import type { Agent, TurnResult } from '../types'
import { noRedaction, type Redact } from '../redact'
import { liveText } from './live-text'
import { APPROVE_ACTION, DENY_ACTION, settleTurn } from './reply'
import { chatThreadIdOf } from './thread-id'
import type {
  ChatAction,
  ChatAgentHandle,
  ChatAgentOptions,
  ChatMessage,
  ChatThread,
} from './types'

type Start = () => Promise<TurnResult>

const runTurn = async (args: {
  thread: ChatThread
  agent: Agent
  redact: Redact
  start: Start
}): Promise<void> => {
  const live = liveText({ agent: args.agent, redact: args.redact })
  const settled = args.start().then(
    (result) => ({ ok: true as const, result }),
    (error: unknown) => {
      live.stop()
      return { ok: false as const, error }
    },
  )
  try {
    const sent = await args.thread.post(live.stream)
    const outcome = await settled
    if (!outcome.ok) throw outcome.error
    await settleTurn({
      thread: args.thread,
      sent,
      result: outcome.result,
      redact: args.redact,
      streamed: live.streamed(),
    })
  } finally {
    live.stop()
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
  const onError =
    options.onError ?? ((error: unknown) => console.error('Chat handler failed', error))

  const threadIdOf = (thread: ChatThread): string => chatThreadIdOf(thread)

  const agentFor = (thread: ChatThread): Promise<Agent> => {
    const threadId = threadIdOf(thread)
    const cached = agents.get(threadId)
    if (cached !== undefined) return cached
    const created = Promise.resolve(options.agent({ threadId }))
    agents.set(threadId, created)
    created.catch(() => agents.delete(threadId))
    return created
  }

  const redactFor = (agent: Agent): Redact => options.redact ?? agent.redact ?? noRedaction

  const startOf =
    (agent: Agent, text: string, messageId: string): Start =>
    () =>
      options.inbox === true ? inboxStart({ agent, text, messageId }) : agent.send(text)

  const handleMessage = async (thread: ChatThread, message: ChatMessage): Promise<void> => {
    const text = message.text.trim()
    if (text === '') return
    const agent = await agentFor(thread)
    await runTurn({
      thread,
      agent,
      redact: redactFor(agent),
      start: startOf(agent, text, message.id),
    })
  }

  const handleAction = async (event: ChatAction): Promise<void> => {
    const thread = event.thread
    const callId = event.value
    if (thread === null || callId === undefined || callId === '') return
    const agent = await agentFor(thread)
    const approved = event.actionId === APPROVE_ACTION
    await runTurn({
      thread,
      agent,
      redact: redactFor(agent),
      start: () => agent.respondToApproval({ callId, approved }),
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
