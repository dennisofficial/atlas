import { KeyEvent } from '@opentui/core'
import { describe, expect, it } from 'bun:test'

import type { RepoTrackingNotice } from '@dltech/atlas-core'

import { noticeKeyAfter } from '../../app/session-notice-keys'
import { EThreadFocus, noticeIdOf } from '../thread-polling'
import {
  scrollTargetOf,
  selectedNotice,
  selectedThread,
  shownGroups,
  withQuery,
  withThreads,
  type ThreadGroup,
} from '../threads-model'
import { opened } from './threads-model-fixtures'

const NOTICE: RepoTrackingNotice = {
  repoFullName: 'hannibalai/lotus-maintainer',
  installUrl: 'https://github.com/apps/atlas/installations/new',
}

const GROUP: ThreadGroup = {
  key: 'lotus',
  label: 'lotus-maintainer',
  unreadCount: 0,
  rowCount: 1,
  firstThreadId: 'thread-a',
  repos: ['hannibalai/lotus-maintainer'],
  notice: NOTICE,
}

const grouped = () =>
  withThreads({
    state: { ...opened(), focus: EThreadFocus.Rows, groups: [GROUP] },
    rows: opened().rows.map((row) => ({ ...row, groupKey: 'lotus' })),
  })

const key = (name: string): KeyEvent =>
  new KeyEvent({
    name,
    ctrl: false,
    meta: false,
    shift: false,
    option: false,
    sequence: '',
    number: false,
    raw: '',
    eventType: 'press',
    source: 'raw',
  })

describe('the notice a project shows', () => {
  it('belongs to the selected conversation while the project is rendered', () => {
    const state = { ...grouped(), index: 0 }

    expect(selectedThread(state)?.threadId).toBe('thread-a')
    expect(selectedNotice(state)).toEqual(NOTICE)
  })

  it('is not reachable once a filter hides every project', () => {
    const state = withQuery({ state: grouped(), query: 'auth' })

    expect(shownGroups(state)).toEqual([])
    expect(selectedNotice(state)).toBeUndefined()
  })
})

describe('filtering away the notice', () => {
  it('takes the hands off the notice actions', () => {
    const onActions = { ...grouped(), index: 0, focus: EThreadFocus.Notice }

    expect(withQuery({ state: onActions, query: 'auth' }).focus).toBe(EThreadFocus.Rows)
  })

  it('leaves the hands on them while the project still shows', () => {
    const onActions = { ...grouped(), index: 0, focus: EThreadFocus.Notice }

    expect(withQuery({ state: onActions, query: '' }).focus).toBe(EThreadFocus.Notice)
  })

  it('does not let tab walk into a hidden notice', () => {
    const hidden = {
      ...withQuery({ state: grouped(), query: 'auth' }),
      focus: EThreadFocus.Rows,
    }

    expect(noticeKeyAfter({ state: hidden, key: key('tab') })).toBeNull()
  })

  it('lets tab walk into the notice of a rendered project', () => {
    const shown = { ...grouped(), index: 0, focus: EThreadFocus.Rows }

    expect(noticeKeyAfter({ state: shown, key: key('tab') })?.state.focus).toBe(EThreadFocus.Notice)
  })
})

describe('the scroll target of the drawer', () => {
  it('names the notice while the hands are on it', () => {
    const state = { ...grouped(), index: 0, focus: EThreadFocus.Notice }

    expect(scrollTargetOf({ state })).toBe(noticeIdOf('lotus'))
  })

  it('names the selected conversation otherwise', () => {
    expect(scrollTargetOf({ state: grouped() })).toBe('thread-b')
  })
})
