import type { ApiClient } from '@dltech/atlas-api-router'

import type { TSaveSource } from './cache-file'

export const capturedSaveSourceOf = async ({
  api,
  threadId,
  pathname,
  name,
}: {
  api: ApiClient
  threadId: string
  pathname: string
  name: string
}): Promise<TSaveSource> => {
  const reply = await api.composerUploads.download.mutate({
    threadId,
    pathname,
    forceDownload: true,
  })
  if (!reply.found) throw new Error('This file is no longer stored.')
  return { url: reply.downloadUrl, name }
}

export const sessionFileSaveSourceOf = async ({
  api,
  sessionId,
  path,
  checkoutId,
}: {
  api: ApiClient
  sessionId: string
  path: string
  checkoutId?: string | undefined
}): Promise<TSaveSource> => {
  if (checkoutId !== undefined) {
    const reply = await api.files.download.mutate({ sessionId, path, checkoutId })
    return { url: reply.downloadUrl, name: reply.name }
  }
  const { file } = await api.contextMirror.read.query({ sessionId, path })
  if (file.type === 'pending') throw new Error('This file is not mirrored yet.')
  if (file.downloadUrl === undefined) throw new Error('This file has no download link.')
  return { url: file.downloadUrl, name: path.split('/').at(-1) ?? path }
}
