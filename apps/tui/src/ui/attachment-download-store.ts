export type AttachmentDownloadSession = {
  sessionId: string
  downloadUpload(input: {
    threadId: string
    pathname: string
  }): Promise<{ found: boolean; downloadUrl?: string | undefined }>
}

let held: AttachmentDownloadSession | undefined

export const applyAttachmentDownloadSession = (
  next: AttachmentDownloadSession | undefined,
): void => {
  held = next
}

export const attachmentDownloadUrlOf = async (pathname: string): Promise<string | undefined> => {
  if (held === undefined) return undefined
  try {
    const reply = await held.downloadUpload({ threadId: held.sessionId, pathname })
    return reply.found ? reply.downloadUrl : undefined
  } catch {
    return undefined
  }
}
