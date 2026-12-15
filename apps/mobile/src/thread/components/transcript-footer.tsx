import type { ReactElement } from 'react'

import type { SessionNameOf } from '../rows'
import { QueuedTurns, type QueuedTurnsProps } from './queued-turns'
import { WorkingFooter } from './transcript-placeholders'

export const transcriptFooterOf = (props: {
  ending: ReactElement | undefined
  working: boolean
  queued: QueuedTurnsProps | undefined
  threadId: string | undefined
  sessionId: string | undefined
  sessionNameOf: SessionNameOf | undefined
}): ReactElement | undefined => {
  const hasQueued = props.queued !== undefined && props.queued.queued.rows.length > 0
  if (!props.working && !hasQueued && props.ending === undefined) return undefined
  return (
    <>
      {props.ending}
      {props.working ? <WorkingFooter /> : null}
      {props.queued === undefined ? null : (
        <QueuedTurns
          {...props.queued}
          threadId={props.threadId}
          sessionId={props.sessionId}
          sessionNameOf={props.sessionNameOf}
        />
      )}
    </>
  )
}
