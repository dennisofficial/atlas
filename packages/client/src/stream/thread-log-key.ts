const SEPARATOR = '/thread/'

export type ThreadLogKey = { sessionId: string; threadId: string }

export const threadLogKeyOf = ({ sessionId, threadId }: ThreadLogKey): string =>
  `${sessionId}${SEPARATOR}${threadId}`

export const threadLogSuffixOf = (threadId: string): string => `${SEPARATOR}${threadId}`

export const sessionOfLogKey = (key: string): string => {
  const at = key.indexOf(SEPARATOR)
  return at === -1 ? key : key.slice(0, at)
}
