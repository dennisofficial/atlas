import { Alert, Share } from 'react-native'

import { localFileOf, type TSaveSource } from './cache-file'
import { saveFailureReasonOf } from './save-file-model'

export type TSaveResolver = () => Promise<TSaveSource>

export const saveFile = async (resolve: TSaveResolver): Promise<void> => {
  try {
    const file = await localFileOf(await resolve())
    await Share.share({ url: file.uri })
  } catch (error) {
    Alert.alert('Save failed', saveFailureReasonOf(error))
  }
}
