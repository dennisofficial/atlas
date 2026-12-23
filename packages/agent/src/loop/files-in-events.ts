import {
  attachmentsOf,
  mediaFilesOf,
  uploadsOf,
  type Event,
  type EventOfType,
  type SaidMediaFile,
  type SaidUpload,
  type ThreadId,
} from '@dltech/atlas-core'

export type FilesInEvents = {
  uploads: readonly SaidUpload[]
  mediaFiles: readonly SaidMediaFile[]
  current: ReadonlySet<string>
}

export const carriesFiles = (
  event: Event,
): event is EventOfType<'user-said'> | EventOfType<'agent-reported'> =>
  event.type === 'user-said' || event.type === 'agent-reported'

export function filesInEvents({
  events,
  threadId,
}: {
  events: readonly Event[]
  threadId: ThreadId
}): FilesInEvents {
  const uploads: SaidUpload[] = []
  const mediaFiles: SaidMediaFile[] = []
  const seenMedia = new Set<string>()
  let current = new Set<string>()
  for (const event of events) {
    if (event.threadId !== threadId) continue
    if (event.type === 'assistant-said') current = new Set()
    if (!carriesFiles(event)) continue
    const attachments = attachmentsOf(event)
    for (const file of mediaFilesOf(attachments)) {
      if (!seenMedia.has(file.hash)) mediaFiles.push(file)
      seenMedia.add(file.hash)
      current.add(file.hash)
    }
    const found = uploadsOf(attachments)
    uploads.push(...found)
    for (const upload of found) current.add(upload.uploadId)
  }
  return { uploads, mediaFiles, current }
}

export function filesOfInterruptedStep(args: {
  events: readonly Event[]
  threadId: ThreadId
}): FilesInEvents {
  const { events, threadId } = args
  const files = filesInEvents(args)
  const stepAt = events.findLastIndex(
    (event) => event.threadId === threadId && event.type === 'assistant-said',
  )
  const asked = filesInEvents({ threadId, events: events.slice(0, Math.max(stepAt, 0)) })
  return { ...files, current: new Set([...files.current, ...asked.current]) }
}
