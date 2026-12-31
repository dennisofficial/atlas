import { LIVE_OP_MAX_BYTES, type FileContent } from '@dltech/atlas-protocol'

export const refusalOf = (args: {
  path: string
  stat: { isFile: boolean; size: number }
}): FileContent | undefined => {
  if (!args.stat.isFile) return { type: 'refused', path: args.path, reason: 'not a file' }
  if (args.stat.size > LIVE_OP_MAX_BYTES)
    return { type: 'refused', path: args.path, reason: 'this file is too large to preview' }
  return undefined
}
