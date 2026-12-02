import { EContextFileKind } from '@dltech/atlas-core'
import type { FileContent } from '@dltech/atlas-protocol'

import type { ContextFileContent } from '../ui/components/context-viewer'

export const viewerContentOf = (content: FileContent | null): ContextFileContent | null => {
  if (content === null || content.type !== 'media') return content
  if (content.kind === EContextFileKind.Image)
    return { type: 'image', data: content.base64, mediaType: content.mime }
  return { type: 'binary', data: content.base64, bytes: content.bytes }
}
