import { space } from '@dltech/atlas-ui/tokens'
import type { ReactElement } from 'react'
import { StyleSheet, View } from 'react-native'

import type { SessionNameOf } from '../rows'
import type { BackgroundWait } from '../session/background-wait'
import { BackgroundWaitRow } from './background-wait-row'
import { QueuedTurns, type QueuedTurnsProps } from './queued-turns'
import { WorkingFooter } from './transcript-placeholders'

export const transcriptFooterOf = (props: {
  ending: ReactElement | undefined
  working: boolean
  waiting: boolean
  background: BackgroundWait | null | undefined
  queued: QueuedTurnsProps | undefined
  threadId: string | undefined
  sessionId: string | undefined
  sessionNameOf: SessionNameOf | undefined
}): ReactElement | undefined => {
  const hasQueued = props.queued !== undefined && props.queued.queued.rows.length > 0
  if (!props.working && !hasQueued && !props.waiting && props.ending === undefined) return undefined
  return (
    <>
      {props.ending}
      {props.working ? <WorkingFooter /> : null}
      {props.waiting && props.background !== undefined && props.background !== null ? (
        <View style={styles.item}>
          <BackgroundWaitRow wait={props.background} />
        </View>
      ) : null}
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

const styles = StyleSheet.create({
  item: {
    paddingVertical: space(1.5),
  },
})
