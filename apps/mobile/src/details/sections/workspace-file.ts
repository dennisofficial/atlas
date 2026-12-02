import { EContextFileKind } from '@dltech/atlas-core'
import type { ContextMirrorFile, FileContent } from '@dltech/atlas-protocol'

export type TFileRead = { file: ContextMirrorFile | undefined; reason: string | undefined }

export const PLAYS_ON_WEB = 'this file plays on web and Mac'

export const workspaceFileOf = (file: FileContent): TFileRead => {
  if (file.type === 'refused') return { file: undefined, reason: file.reason }
  if (file.type === 'text') return { file, reason: undefined }
  if (file.kind !== EContextFileKind.Image) return { file: undefined, reason: PLAYS_ON_WEB }
  const url = `data:${file.mime};base64,${file.base64}`
  return {
    file: {
      type: 'image',
      path: file.path,
      mime: file.mime,
      bytes: file.bytes,
      url,
      downloadUrl: url,
    },
    reason: undefined,
  }
}
