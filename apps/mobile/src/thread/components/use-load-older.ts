import { useCallback, useRef } from 'react'

export const loadOlderThenReveal = async ({
  load,
  firstRowId,
  isNearTop,
  reveal,
}: {
  load: () => Promise<number>
  firstRowId: string | undefined
  isNearTop: () => boolean
  reveal: (firstRowIdBefore: string | undefined) => void
}): Promise<void> => {
  const added = await load().catch(() => 0)
  if (added > 0 && isNearTop()) reveal(firstRowId)
}

export const useLoadOlder = ({
  onLoadOlder,
  firstRowId,
  isNearTop,
  reveal,
}: {
  onLoadOlder: (() => Promise<number>) | undefined
  firstRowId: string | undefined
  isNearTop: () => boolean
  reveal: (firstRowIdBefore: string | undefined) => void
}) => {
  const loading = useRef(false)
  return useCallback(() => {
    if (onLoadOlder === undefined || loading.current) return
    loading.current = true
    void loadOlderThenReveal({ load: onLoadOlder, firstRowId, isNearTop, reveal }).finally(() => {
      loading.current = false
    })
  }, [onLoadOlder, firstRowId, isNearTop, reveal])
}
