import { attachmentSourceOf } from '@dltech/atlas-client/transcript'
import type { Attachment } from '@dltech/atlas-core'
import { EChangeSide } from '@dltech/atlas-protocol'

import { fetchChangeContent } from '@/features/sessions/changes/changes-api'
import { fetchContextFile } from '@/features/sessions/data/context-files'
import { mediaUrls } from '@/features/threads/data/media-urls'
import { api, cloudCall } from '@/lib/api-client'

import { fileNameOf, saveAttachmentUrl, saveFetched } from './save-file'

const NOT_STORED = 'The file is no longer stored'

export async function downloadUpload(args: { sessionId: string; pathname: string }) {
  const reply = await cloudCall(
    api.composerUploads.download.mutate({
      threadId: args.sessionId,
      pathname: args.pathname,
      forceDownload: true,
    }),
  )
  if (!reply.found) throw new Error(NOT_STORED)
  saveAttachmentUrl(reply.downloadUrl)
}

export async function downloadAttachment(args: { sessionId: string; attachment: Attachment }) {
  const { sessionId, attachment } = args
  const source = attachmentSourceOf(attachment)
  if (source.kind === 'upload') return downloadUpload({ sessionId, pathname: source.pathname })
  const url =
    source.kind === 'media' ? await mediaUrls.urlOf({ sessionId, hash: source.hash }) : source.uri
  return saveFetched({ url, name: attachment.name })
}

export async function downloadContextFile(args: { sessionId: string; path: string }) {
  const { file } = await fetchContextFile(args)
  if (file.type === 'pending' || file.downloadUrl === undefined) throw new Error(NOT_STORED)
  saveAttachmentUrl(file.downloadUrl)
}

export async function downloadWorkspaceFile(args: {
  sessionId: string
  checkoutId: string
  path: string
}) {
  const { downloadUrl } = await cloudCall(api.files.download.mutate(args))
  saveAttachmentUrl(downloadUrl)
}

export async function downloadChangedFile(args: {
  sessionId: string
  checkoutId: string
  path: string
}) {
  const { url } = await fetchChangeContent({ ...args, side: EChangeSide.Current })
  await saveFetched({ url, name: fileNameOf(args.path) })
}
