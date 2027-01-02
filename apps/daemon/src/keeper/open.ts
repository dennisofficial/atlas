import { messageOf } from '@dltech/atlas-core'

import type { Keeper } from './client'
import { connectKeeper } from './connect'
import { localKeeper } from './local'

export const openKeeper = async (args: {
  home: string
  entry: string
  env: Record<string, string | undefined>
}): Promise<{ keeper: Keeper; closed: Promise<void> | null; adopted: boolean }> => {
  try {
    return await connectKeeper(args)
  } catch (error) {
    console.error(
      `atlas-daemon runs without a keeper, so a restart stops its processes: ${messageOf(error)}`,
    )
    return { keeper: localKeeper(), closed: null, adopted: false }
  }
}
