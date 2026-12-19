import {
  Message,
  parseMarkdown,
  type Adapter,
  type AdapterPostableMessage,
  type FetchResult,
  type Message as ChatMessage,
  type ThreadInfo,
} from 'chat'

export type Recorded = {
  kind: 'post' | 'edit'
  messageId: string
  text: string
  threadId: string
}

export type FakeAdapter = {
  adapter: Adapter
  deleted: string[]
  recorded: Recorded[]
}

const textOf = (message: AdapterPostableMessage): string => {
  if (typeof message === 'string') return message
  if ('markdown' in message) return message.markdown
  if ('type' in message && message.type === 'card') return '[card]'
  return ''
}

export const fakeAdapter = (name = 'fake'): FakeAdapter => {
  const recorded: Recorded[] = []
  const deleted: string[] = []
  let next = 0
  const adapter: Adapter = {
    name,
    userName: 'atlas',
    addReaction: async () => {},
    channelIdFromThreadId: (threadId) => threadId.split(':').slice(0, 2).join(':'),
    decodeThreadId: (threadId) => threadId,
    deleteMessage: async (_threadId, messageId) => {
      deleted.push(messageId)
    },
    editMessage: async (threadId, messageId, message) => {
      recorded.push({ kind: 'edit', messageId, text: textOf(message), threadId })
      return { id: messageId, threadId, raw: {} }
    },
    encodeThreadId: (data) => String(data),
    fetchMessages: async (): Promise<FetchResult> => ({ messages: [] }),
    fetchThread: async (threadId): Promise<ThreadInfo> => ({
      id: threadId,
      channelId: threadId.split(':').slice(0, 2).join(':'),
      metadata: {},
    }),
    handleWebhook: async () => new Response('ok'),
    initialize: async () => {},
    parseMessage: (raw) => raw as ChatMessage,
    removeReaction: async () => {},
    renderFormatted: () => '',
    startTyping: async () => {},
    postMessage: async (threadId, message) => {
      next += 1
      const messageId = `${threadId}-${next}`
      recorded.push({ kind: 'post', messageId, text: textOf(message), threadId })
      return { id: messageId, threadId, raw: {} }
    },
  }
  return { adapter, deleted, recorded }
}

export const messageOf = (args: {
  id: string
  threadId: string
  text: string
  isMention?: boolean | undefined
}): ChatMessage =>
  new Message({
    id: args.id,
    threadId: args.threadId,
    text: args.text,
    formatted: parseMarkdown(args.text),
    raw: {},
    attachments: [],
    author: {
      userId: 'U1',
      userName: 'dennis',
      fullName: 'Dennis',
      isBot: false,
      isMe: false,
    },
    metadata: { dateSent: new Date(0), edited: false },
    ...(args.isMention === undefined ? {} : { isMention: args.isMention }),
  })
