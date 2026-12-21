import React from 'react'

import type { RepoTrackingNotice } from '@dltech/atlas-core'

import { useClickRegion } from '../hooks/use-click-region'
import { theme } from '../theme'
import {
  ENoticeAction,
  NOTICE_ACTION_LABEL,
  NOTICE_ACTIONS,
  POLLING_NOTICE_TEXT,
} from '../thread-polling'
import { DrawerLine } from './drawer'
import { clipSpans } from './sidebar/cells'
import { Spans, type Span } from './spans'

function NoticeAction(props: {
  action: ENoticeAction
  focused: boolean
  onActivate: () => void
}): React.ReactNode {
  const click = useClickRegion(props.onActivate)
  const band = props.focused ? theme.hoverBg : click.wash.bg
  const label: Span = { text: `[${NOTICE_ACTION_LABEL[props.action]}]`, fg: theme.link }

  return (
    <DrawerLine press={click.handlers} {...(band === undefined ? {} : { band })}>
      <text>
        <Spans spans={[label]} />
      </text>
    </DrawerLine>
  )
}

export function ThreadNoticeLine(props: {
  notice: RepoTrackingNotice
  noticeId: string
  cells: number
  focusedAction: number
  onInstall: (installUrl: string) => void
  onDismiss: (repoFullName: string) => void
}): React.ReactNode {
  const handleActivate = (action: ENoticeAction): void => {
    if (action === ENoticeAction.Install) props.onInstall(props.notice.installUrl)
    else props.onDismiss(props.notice.repoFullName)
  }

  return (
    <box id={props.noticeId} flexDirection="column" flexShrink={0}>
      <DrawerLine>
        <text>
          <Spans
            spans={clipSpans({
              spans: [{ text: POLLING_NOTICE_TEXT, fg: theme.meta }],
              cells: props.cells,
            })}
          />
        </text>
      </DrawerLine>
      <box flexDirection="row" flexShrink={0}>
        {NOTICE_ACTIONS.map((action, index) => (
          <NoticeAction
            key={action}
            action={action}
            focused={props.focusedAction === index}
            onActivate={() => handleActivate(action)}
          />
        ))}
      </box>
    </box>
  )
}
