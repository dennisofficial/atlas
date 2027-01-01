import { useEffect } from 'react'

import { useReloadOnFocus } from '../skills/use-reload-on-focus'
import { affectsBacklog, subscribeBacklogChanged } from './backlog-changes'

export const useBacklogLive = ({
  projectId,
  reload,
}: {
  projectId: string | undefined
  reload: () => void
}) => {
  useEffect(
    () =>
      subscribeBacklogChanged((changed) => {
        if (affectsBacklog({ changed, watched: projectId })) reload()
      }),
    [projectId, reload],
  )
  useReloadOnFocus(reload)
}
