import { Glob } from 'bun'
import { describe, expect, it } from 'bun:test'
import { join } from 'node:path'

import { APP_TAB_ITEMS, EAppTab, isSessionsPath, isTabPath, SESSIONS_HREF } from '../tabs'

const APP_ROUTES = join(import.meta.dir, '../../app/(app)')

const pathnameOfRoute = (file: string): string =>
  `/${file
    .replace(/\.tsx$/, '')
    .replace(/\([^)]*\)\//g, '')
    .replace(/(^|\/)index$/, '')}`

describe('APP_TAB_ITEMS', () => {
  it('lists the five tabs in bar order with their labels and routes', () => {
    expect(Object.values(APP_TAB_ITEMS).map((item) => [item.tab, item.label, item.href])).toEqual([
      [EAppTab.Sessions, 'Sessions', '/sessions'],
      [EAppTab.Routines, 'Routines', '/routines'],
      [EAppTab.Factory, 'Factory', '/factory'],
      [EAppTab.Projects, 'Projects', '/projects'],
      [EAppTab.Artifacts, 'Artifacts', '/artifacts'],
    ])
  })

  it('names the tab after its route so a native tab trigger can use either', () => {
    for (const item of Object.values(APP_TAB_ITEMS)) expect(item.href).toBe(`/${item.tab}`)
    expect(APP_TAB_ITEMS[EAppTab.Sessions].href).toBe(SESSIONS_HREF)
  })
})

describe('isTabPath', () => {
  it('holds for exactly the routes inside the tab bar', () => {
    const routes = [...new Glob('**/*.tsx').scanSync({ cwd: APP_ROUTES })].filter(
      (file) => !file.endsWith('_layout.tsx'),
    )
    const inside = routes.filter((file) => file.startsWith('(tabs)/'))

    expect(inside.length).toBeGreaterThan(0)
    expect(routes.filter((file) => isTabPath(pathnameOfRoute(file))).sort()).toEqual(inside.sort())
  })
})

describe('isSessionsPath', () => {
  it('covers the sessions root and every session under it', () => {
    expect(isSessionsPath('/sessions')).toBe(true)
    expect(isSessionsPath('/sessions/')).toBe(true)
    expect(isSessionsPath('/sessions/ses_1')).toBe(true)
    expect(isSessionsPath('/routines')).toBe(false)
    expect(isSessionsPath('/')).toBe(false)
    expect(isSessionsPath('/sessionsx')).toBe(false)
  })
})
