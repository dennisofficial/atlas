import * as Updates from 'expo-updates'

import { closeSessionLogBeforeReload } from '../thread/session/session-cache'

const CLOSE_BUDGET_MS = 2_000

const elapsed = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

export const reloadApp = async (): Promise<void> => {
  await Promise.race([
    closeSessionLogBeforeReload().catch(() => undefined),
    elapsed(CLOSE_BUDGET_MS),
  ])
  await Updates.reloadAsync()
}
