import { bytesOfBase64 } from '@dltech/atlas-client/settings'
import { Share } from 'react-native'

import { cacheFileOf } from '../thread/files/cache-file'

export const downloadSkillFile = async ({ path, content }: { path: string; content: string }) => {
  const file = cacheFileOf(path.split('/').at(-1) ?? path)
  file.write(bytesOfBase64(content))
  await Share.share({ url: file.uri })
}
