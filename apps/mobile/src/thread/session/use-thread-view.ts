import { useMemo, useRef, useState } from 'react'

import { isTurnRunning, type SessionSnapshot } from '@dltech/atlas-client/stream'
import { createTranscriptFold } from '@dltech/atlas-client/transcript'

import type { ThreadRow } from '../rows'
import { createThreadDurable, threadModelOf, viewOf, type ThreadView } from './rows'

export const useThreadView = (args: { snapshot: SessionSnapshot }): ThreadView => {
  const { snapshot } = args
  const [durableOf] = useState(() => createThreadDurable(createTranscriptFold()))
  const durable = durableOf({
    snapshot: {
      events: snapshot.events,
      foldable: snapshot.foldable,
      pending: snapshot.pending,
    },
  })
  const model = useMemo(
    () =>
      threadModelOf({
        durable,
        overlay: snapshot.overlay,
        events: snapshot.events,
        toolOutputs: snapshot.toolOutputs,
        working: isTurnRunning(snapshot.status),
      }),
    [durable, snapshot.overlay, snapshot.events, snapshot.toolOutputs, snapshot.status],
  )
  const settled = useRef<readonly ThreadRow[]>([])
  return useMemo(() => {
    const view = viewOf({ durable, model, snapshot, previous: settled.current })
    settled.current = view.rows
    return view
  }, [durable, model, snapshot])
}
