import { Share } from 'react-native'

import { localFileOf } from '../files/cache-file'
import { type Photo, photoFileNameOf } from './photo-store'

export const sharePhoto = async (photo: Photo) => {
  const file = await localFileOf({ url: photo.uri, name: photoFileNameOf(photo) })
  await Share.share({ url: file.uri })
}
