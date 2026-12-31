import { Alert } from 'react-native'

import type { TSaveSource } from './cache-file'
import { saveFailureReasonOf } from './save-file-model'

export type TSaveResolver = () => Promise<TSaveSource>

export const saveFile = async (resolve: TSaveResolver): Promise<void> => {
  try {
    const { url, name } = await resolve()
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = name
    anchor.click()
  } catch (error) {
    Alert.alert('Save failed', saveFailureReasonOf(error))
  }
}
