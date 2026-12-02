export const ownsSessionFileLinks = ({
  senderSessionId,
  sessionId,
}: {
  senderSessionId: string | null | undefined
  sessionId: string | undefined
}): boolean => senderSessionId === undefined || senderSessionId === sessionId
