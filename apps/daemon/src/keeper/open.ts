import { messageOf } from '@dltech/atlas-core'

import type { Keeper } from './client'
import { connectKeeper } from './connect'
import { localKeeper } from './local'
import { acquireKeeperLock, type KeeperLock } from './lock'
import { reapOrphans } from './roster'

const heldByThisDaemon: KeeperLock[] = []

const noKeeperLives = (home: string): boolean => {
  let lock: KeeperLock | null
  try {
    lock = acquireKeeperLock(home)
  } catch {
    return true
  }
  if (lock === null) return false
  heldByThisDaemon.push(lock)
  return true
}

export const openKeeper = async (args: {
  home: string
  entry: string
  env: Record<string, string | undefined>
  deadlineMs?: number | undefined
}): Promise<{ keeper: Keeper; closed: Promise<void> | null; adopted: boolean }> => {
  try {
    return await connectKeeper(args)
  } catch (error) {
    if (!noKeeperLives(args.home)) throw error
    reapOrphans(args.home)
    console.error(
      `atlas-daemon runs without a keeper, so a restart stops its processes: ${messageOf(error)}`,
    )
    return { keeper: localKeeper(), closed: null, adopted: false }
  }
}
