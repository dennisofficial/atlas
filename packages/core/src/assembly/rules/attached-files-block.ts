import type { SaidMediaFile } from '../../attachments/media-files'
import type { SaidUpload } from '../../attachments/legacy-said'
import { systemContext } from '../../context/envelope'
import { uploadPathOf } from '../../uploads/paths'
import { EUploadState, type UploadPlacement } from '../../uploads/placement'

const UNITS = ['B', 'KB', 'MB', 'GB']
const STEP = 1024

function sizeLabel(bytes: number): string {
  let value = bytes
  let unit = 0
  while (value >= STEP && unit < UNITS.length - 1) {
    value /= STEP
    unit += 1
  }
  return unit === 0 ? `${value} B` : `${value.toFixed(1)} ${UNITS[unit]}`
}

type AttachedFile = { id: string; name: string; size: number; mediaType: string }

const uploadFileOf = (upload: SaidUpload): AttachedFile => ({
  id: upload.uploadId,
  name: upload.name,
  size: upload.size,
  mediaType: upload.mediaType,
})

const mediaFileOf = (file: SaidMediaFile): AttachedFile => ({
  id: file.hash,
  name: file.name,
  size: file.size,
  mediaType: file.mediaType,
})

const SHOWN = ', shown in this message, so there is no need to read it'

function lineOf({
  file,
  placements,
  shownFiles,
}: {
  file: AttachedFile
  placements: ReadonlyMap<string, UploadPlacement> | undefined
  shownFiles: ReadonlySet<string>
}): string {
  const placement = placements?.get(file.id)
  if (placement?.state === EUploadState.Missing) return `- ${file.name}: no longer available`
  const path =
    placement?.state === EUploadState.Ready
      ? placement.path
      : uploadPathOf({ fileId: file.id, name: file.name })
  const shown = shownFiles.has(file.id) ? SHOWN : ''
  return `- ${path} (${sizeLabel(file.size)}, ${file.mediaType})${shown}`
}

const OPERATOR_ATTACHED = 'The operator attached these files:'

export const SENDER_ATTACHED = 'The sender attached these files:'

export function attachedFilesBlock({
  uploads,
  mediaFiles,
  placements,
  shownFiles = new Set(),
  named = [],
  intro = OPERATOR_ATTACHED,
}: {
  uploads: readonly SaidUpload[]
  mediaFiles: readonly SaidMediaFile[]
  placements: ReadonlyMap<string, UploadPlacement> | undefined
  shownFiles?: ReadonlySet<string> | undefined
  named?: readonly string[] | undefined
  intro?: string | undefined
}): string {
  const files = [...uploads.map(uploadFileOf), ...mediaFiles.map(mediaFileOf)]
  const lines = [...files.map((file) => lineOf({ file, placements, shownFiles })), ...named]
  return systemContext({
    slot: 'uploads',
    key: 'uploads',
    content: [intro, ...lines].join('\n'),
  })
}
