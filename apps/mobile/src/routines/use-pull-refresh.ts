import { useCallback, useState } from 'react'

export const isPullRunning = (args: { pulledAt: number | null; settled: number }): boolean =>
  args.pulledAt === args.settled

export const usePullRefresh = ({
  settled,
  reload,
}: {
  settled: number
  reload: () => void
}): { refreshing: boolean; handleRefresh: () => void } => {
  const [pulledAt, setPulledAt] = useState<number | null>(null)

  const handleRefresh = useCallback(() => {
    setPulledAt(settled)
    reload()
  }, [settled, reload])

  return { refreshing: isPullRunning({ pulledAt, settled }), handleRefresh }
}
