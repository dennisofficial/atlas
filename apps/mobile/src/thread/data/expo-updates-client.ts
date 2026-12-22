import * as Updates from 'expo-updates'

import { reloadApp } from '../../updates/reload-app'
import type { UpdatesClient } from './update-check'

export const expoUpdatesClient: UpdatesClient = {
  check: () => Updates.checkForUpdateAsync(),
  fetch: () => Updates.fetchUpdateAsync(),
  reload: reloadApp,
}
