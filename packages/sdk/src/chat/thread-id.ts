import type { ChatThread } from './types'

/** The Atlas thread id for one Chat SDK thread: stable across a restart and across processes. */
export const chatThreadIdOf = (thread: Pick<ChatThread, 'id'>): string => `chat:${thread.id}`
