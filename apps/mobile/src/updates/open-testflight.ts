import { Linking } from 'react-native'

import { TESTFLIGHT_APP_URL, TESTFLIGHT_FALLBACK_URL } from './native-build'

export const openTestflight = async (): Promise<void> => {
  try {
    await Linking.openURL(TESTFLIGHT_APP_URL)
  } catch {
    await Linking.openURL(TESTFLIGHT_FALLBACK_URL)
  }
}
