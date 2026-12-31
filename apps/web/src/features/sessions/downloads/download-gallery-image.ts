import type { CarouselImage } from '@dltech/atlas-ui/ai/image-carousel'

import { contextPathOf } from '@/features/sessions/panel/pane-open'
import { EGallerySource, type GallerySource } from '@/features/threads/data/transcript-gallery'

import { downloadAttachment, downloadContextFile } from './downloads'
import { saveFetched } from './save-file'

export async function downloadGalleryImage(args: {
  sessionId: string
  source: GallerySource | undefined
  image: CarouselImage | undefined
}): Promise<void> {
  const { sessionId, source, image } = args
  if (source?.kind === EGallerySource.Attachment)
    return downloadAttachment({ sessionId, attachment: source.attachment })
  const contextPath =
    source === undefined ? undefined : contextPathOf({ path: source.path, sessionId })
  if (contextPath !== undefined) return downloadContextFile({ sessionId, path: contextPath })
  if (image?.src === undefined) throw new Error('The image has not loaded yet')
  return saveFetched({ url: image.src, name: image.path ?? image.alt })
}
