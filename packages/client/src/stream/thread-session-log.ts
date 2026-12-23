import type { SessionLog } from './session-log'
import { sessionOfLogKey, threadLogKeyOf, threadLogSuffixOf } from './thread-log-key'

/** Keeps one sub-agent thread in the device log of its session, under a key of its own. */
export const threadSessionLog = (args: { log: SessionLog; threadId: string }): SessionLog => {
  const { log, threadId } = args
  const keyOf = (sessionId: string): string => threadLogKeyOf({ sessionId, threadId })
  const keyed = <T extends { sessionId: string }>(input: T): T => ({
    ...input,
    sessionId: keyOf(input.sessionId),
  })
  const ownKeys = async (): Promise<readonly string[]> => {
    const suffix = threadLogSuffixOf(threadId)
    return (await log.listSessions()).filter((key) => key.endsWith(suffix))
  }

  return {
    appendPage: (input) => log.appendPage(keyed(input)),
    readRange: (input) => log.readRange(keyed(input)),
    readTail: (input) => log.readTail(keyed(input)),
    readBefore: (input) => log.readBefore(keyed(input)),
    loadSnapshot: (sessionId) => log.loadSnapshot(keyOf(sessionId)),
    saveSnapshot: (input) => log.saveSnapshot(keyed(input)),
    deleteSession: (sessionId) => log.deleteSession(keyOf(sessionId)),
    listSessions: async () => (await ownKeys()).map(sessionOfLogKey),
    clear: async () => {
      await Promise.all((await ownKeys()).map((key) => log.deleteSession(key)))
    },
    storeId: async () => log.storeId?.(),
  }
}
