import { describe, expect, it } from 'bun:test'
import type { Href } from 'expo-router'

import {
  ENavigationAction,
  sessionArrivalOf,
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
const popTo = (href: Href): TNavigationAction => ({ action: ENavigationAction.PopTo, href })

describe('sessionArrivalOf', () => {
  it('pops to the transcript inside the sessions tab and then replaces it', () => {
    for (const pathname of ['/sessions/ses_1', '/sessions/ses_1/file']) {
      expect(sessionArrivalOf({ pathname, id: 'ses_2', selected: 'ses_1' })).toEqual([
        popTo('/sessions/ses_1'),
        replaceWith('/sessions/ses_2'),
      ])
    }
  })

  it('switches from another tab first, then pops and replaces, so no session screens stack', () => {
    for (const pathname of ['/routines/rt-1', '/factory', '/factory/p1/job/rt-1', '/projects']) {
      expect(sessionArrivalOf({ pathname, id: 'ses_2', selected: 'ses_1' })).toEqual([
        replaceWith('/sessions'),
        popTo('/sessions/ses_1'),
        replaceWith('/sessions/ses_2'),
      ])
    }
  })

  it('closes a screen above the tabs instead of pushing a second set of tabs', () => {
    for (const pathname of ['/backlog/p1/3', '/decisions', '/new', '/session-info/ses_1']) {
      expect(sessionArrivalOf({ pathname, id: 'ses_2', selected: 'ses_1' })).toEqual([
        popTo('/sessions'),
        popTo('/sessions/ses_1'),
        replaceWith('/sessions/ses_2'),
      ])
    }
  })

  it('only pops to the session that is already selected', () => {
    expect(
      sessionArrivalOf({ pathname: '/sessions/ses_1/shell', id: 'ses_1', selected: 'ses_1' }),
    ).toEqual([popTo('/sessions/ses_1')])
    expect(sessionArrivalOf({ pathname: '/factory', id: 'ses_1', selected: 'ses_1' })).toEqual([
      replaceWith('/sessions'),
      popTo('/sessions/ses_1'),
    ])
  })

  it('pops to the asked session when no session was selected yet', () => {
    expect(sessionArrivalOf({ pathname: '/routines', id: 'ses_2', selected: null })).toEqual([
      replaceWith('/sessions'),
      popTo('/sessions/ses_2'),
      replaceWith('/sessions/ses_2'),
    ])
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
