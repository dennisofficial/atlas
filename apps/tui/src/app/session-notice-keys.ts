import type { KeyEvent } from '@opentui/core'

import type { RepoTrackingNotice } from '@dltech/atlas-core'

import { actionIndexAfter, ENoticeAction, EThreadFocus, NOTICE_ACTIONS } from '../ui/thread-polling'
import { selectedNotice, type ThreadsState } from '../ui/threads-model'

export type NoticeKey = {
  state: ThreadsState
  activate?: { notice: RepoTrackingNotice; action: ENoticeAction } | undefined
}

export function noticeKeyAfter(args: { state: ThreadsState; key: KeyEvent }): NoticeKey | null {
  const { state, key } = args

  if (key.name === 'tab') {
    if (selectedNotice(state) === undefined) return null
    const focus = state.focus === EThreadFocus.Notice ? EThreadFocus.Rows : EThreadFocus.Notice
    return { state: { ...state, focus, actionIndex: 0 } }
  }

  if (state.focus !== EThreadFocus.Notice) return null

  const notice = selectedNotice(state)
  if (notice === undefined) return { state: { ...state, focus: EThreadFocus.Rows, actionIndex: 0 } }

  const index = state.actionIndex ?? 0
  if (key.name === 'left' || key.name === 'up')
    return {
      state: {
        ...state,
        actionIndex: actionIndexAfter({ index, count: NOTICE_ACTIONS.length, delta: -1 }),
      },
    }
  if (key.name === 'right' || key.name === 'down')
    return {
      state: {
        ...state,
        actionIndex: actionIndexAfter({ index, count: NOTICE_ACTIONS.length, delta: 1 }),
      },
    }
  if (key.name !== 'return') return { state }

  const action = NOTICE_ACTIONS[index]
  return action === undefined ? { state } : { state, activate: { notice, action } }
}
