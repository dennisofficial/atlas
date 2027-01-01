import { describe, expect, it } from 'bun:test'
import type { Href } from 'expo-router'

import {
  ENavigationAction,
  sessionArrivalOf,
  sessionOpenOf,
  sessionsTabHrefOf,
  SETTINGS_HREF,
  tabBarHiddenOf,
  type TNavigationAction,
} from '../root-navigation'

describe('sessionsTabHrefOf', () => {
  it('opens the sessions root with no selection', () => {
    expect(sessionsTabHrefOf({ selected: null })).toBe('/sessions')
  })

  it('opens the selected session', () => {
    expect(sessionsTabHrefOf({ selected: 'ses_1' })).toBe('/sessions/ses_1')
  })

  it('encodes an id that holds a path separator', () => {
    expect(sessionsTabHrefOf({ selected: 'a/b' })).toBe('/sessions/a%2Fb')
  })
})

const replaceWith = (href: Href): TNavigationAction => ({
  action: ENavigationAction.Replace,
  href,
})
const resetTo = (href: Href): TNavigationAction => ({ action: ENavigationAction.ResetStack, href })

describe('sessionArrivalOf', () => {
  it('replaces the session on screen inside the sessions tab', () => {
    expect(
      sessionArrivalOf({ pathname: '/sessions/ses_1', id: 'ses_2', selected: 'ses_1' }),
    ).toEqual([replaceWith('/sessions/ses_2')])
  })

  it('switches from another tab first and then replaces, so no session screens stack', () => {
    for (const pathname of ['/routines/rt-1', '/factory', '/factory/p1/job/rt-1', '/projects']) {
      expect(sessionArrivalOf({ pathname, id: 'ses_2', selected: 'ses_1' })).toEqual([
        replaceWith('/sessions/ses_1'),
        replaceWith('/sessions/ses_2'),
      ])
    }
  })

  it('closes a screen above the tabs instead of pushing a second set of tabs', () => {
    for (const pathname of ['/backlog/p1/3', '/decisions', '/archived', '/session-info/ses_1']) {
      expect(sessionArrivalOf({ pathname, id: 'ses_2', selected: 'ses_1' })).toEqual([
        resetTo('/sessions/ses_1'),
        replaceWith('/sessions/ses_2'),
      ])
    }
  })

  it('goes once to the session that is already selected', () => {
    expect(sessionArrivalOf({ pathname: '/factory', id: 'ses_1', selected: 'ses_1' })).toEqual([
      replaceWith('/sessions/ses_1'),
    ])
    expect(sessionArrivalOf({ pathname: '/decisions', id: 'ses_1', selected: 'ses_1' })).toEqual([
      resetTo('/sessions/ses_1'),
    ])
  })

  it('passes the sessions list when no session was selected yet', () => {
    expect(sessionArrivalOf({ pathname: '/routines', id: 'ses_2', selected: null })).toEqual([
      replaceWith('/sessions'),
      replaceWith('/sessions/ses_2'),
    ])
  })
})

describe('sessionOpenOf', () => {
  it('replaces the current session inside the sessions tab', () => {
    expect(sessionOpenOf({ pathname: '/sessions', id: 'ses_2' })).toEqual({
      action: ENavigationAction.Replace,
      href: '/sessions/ses_2',
    })
    expect(sessionOpenOf({ pathname: '/sessions/ses_1', id: 'ses_2' })).toEqual({
      action: ENavigationAction.Replace,
      href: '/sessions/ses_2',
    })
  })

  it('resets the stack onto the session from another tab', () => {
    expect(sessionOpenOf({ pathname: '/routines', id: 'ses_2' })).toEqual({
      action: ENavigationAction.ResetStack,
      href: '/sessions/ses_2',
    })
    expect(sessionOpenOf({ pathname: SETTINGS_HREF, id: 'ses_2' })).toEqual({
      action: ENavigationAction.ResetStack,
      href: '/sessions/ses_2',
    })
  })
})

describe('tabBarHiddenOf', () => {
  const bottomBar = { sideColumn: false }
  const sideBar = { sideColumn: true }

  it('shows the bar on the other tabs', () => {
    expect(tabBarHiddenOf({ pathname: '/routines', drawerOpen: false, ...bottomBar })).toBe(false)
    expect(tabBarHiddenOf({ pathname: '/projects', drawerOpen: false, ...bottomBar })).toBe(false)
    expect(tabBarHiddenOf({ pathname: '/artifacts', drawerOpen: false, ...bottomBar })).toBe(false)
  })

  it('hides a bottom bar on the sessions tab while the drawer is closed', () => {
    expect(tabBarHiddenOf({ pathname: '/sessions', drawerOpen: false, ...bottomBar })).toBe(true)
    expect(tabBarHiddenOf({ pathname: '/sessions/ses_1', drawerOpen: false, ...bottomBar })).toBe(
      true,
    )
  })

  it('keeps a bar in the side column on the sessions tab while the drawer is closed', () => {
    expect(tabBarHiddenOf({ pathname: '/sessions', drawerOpen: false, ...sideBar })).toBe(false)
    expect(tabBarHiddenOf({ pathname: '/sessions/ses_1', drawerOpen: false, ...sideBar })).toBe(
      false,
    )
  })

  it('shows the bar on the sessions tab while the drawer is open', () => {
    expect(tabBarHiddenOf({ pathname: '/sessions', drawerOpen: true, ...bottomBar })).toBe(false)
    expect(tabBarHiddenOf({ pathname: '/sessions/ses_1', drawerOpen: true, ...bottomBar })).toBe(
      false,
    )
  })

  it('keeps the bar over a page pushed above the tabs', () => {
    expect(tabBarHiddenOf({ pathname: SETTINGS_HREF, drawerOpen: false, ...bottomBar })).toBe(false)
    expect(tabBarHiddenOf({ pathname: '/new', drawerOpen: false, ...bottomBar })).toBe(false)
  })
})
