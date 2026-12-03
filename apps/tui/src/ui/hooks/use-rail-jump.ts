import { railJumpKeysOf, type RailPromptMark } from '@dltech/atlas-client/stream'
import { useCallback, useRef } from 'react'

const JUMP_RETRY_FRAMES = 5

const JUMP_RETRY_MS = 16

type RailJump = {
  marks: readonly RailPromptMark[]
  jumpTo: (key: string) => boolean
  onLoadThrough?: ((seq: number) => Promise<number>) | undefined
}

export function useRailJump(args: RailJump): (key: string) => Promise<void> {
  const live = useRef(args)
  live.current = args

  return useCallback(async (key: string): Promise<void> => {
    const { marks, jumpTo, onLoadThrough } = live.current
    const mark = marks.find((held) => held.key === key)
    if (mark !== undefined && !mark.loaded) await onLoadThrough?.(mark.seq)

    const candidates = railJumpKeysOf({ marks, key })
    let frames = 0
    const attempt = (): void => {
      if (candidates.some((candidate) => jumpTo(candidate))) return
      frames += 1
      if (frames < JUMP_RETRY_FRAMES) setTimeout(attempt, JUMP_RETRY_MS)
    }
    attempt()
  }, [])
}
