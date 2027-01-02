import type { Href } from 'expo-router'

import { isSessionsPath, isTabPath, SESSIONS_HREF } from './tabs'

export const SETTINGS_HREF = '/settings'

export enum ENavigationAction {
  None = 'none',
  Replace = 'replace',
  PopTo = 'pop-to',
}

export type TNavigationAction =
  | { action: ENavigationAction.None }
  | { action: ENavigationAction.Replace; href: Href }
  | { action: ENavigationAction.PopTo; href: Href }

export const sessionsTabHrefOf = ({ selected }: { selected: string | null }): Href =>
  selected === null ? SESSIONS_HREF : `${SESSIONS_HREF}/${encodeURIComponent(selected)}`

const surfacingOf = (pathname: string): TNavigationAction[] => {
  if (isSessionsPath(pathname)) return []
  const action = isTabPath(pathname) ? ENavigationAction.Replace : ENavigationAction.PopTo
  return [{ action, href: SESSIONS_HREF }]
}

export const sessionArrivalOf = ({
  pathname,
  id,
  selected,
}: {
  pathname: string
  id: string
  selected: string | null
}): TNavigationAction[] => {
  const popped: TNavigationAction = {
    action: ENavigationAction.PopTo,
    href: sessionsTabHrefOf({ selected: selected ?? id }),
  }
  const steps = [...surfacingOf(pathname), popped]
  if (selected === id) return steps
  return [
    ...steps,
    { action: ENavigationAction.Replace, href: sessionsTabHrefOf({ selected: id }) },
  ]
}

export const tabBarHiddenOf = ({
  pathname,
  drawerOpen,
  sideColumn,
}: {
  pathname: string
  drawerOpen: boolean
  sideColumn: boolean
}): boolean => !sideColumn && isSessionsPath(pathname) && !drawerOpen
