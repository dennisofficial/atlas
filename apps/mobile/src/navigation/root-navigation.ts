import type { Href } from 'expo-router'

import { isSessionsPath, isTabPath, SESSIONS_HREF } from './tabs'

export const SETTINGS_HREF = '/settings'

export enum ENavigationAction {
  None = 'none',
  Replace = 'replace',
  ResetStack = 'reset-stack',
}

export type TNavigationAction =
  | { action: ENavigationAction.None }
  | { action: ENavigationAction.Replace; href: Href }
  | { action: ENavigationAction.ResetStack; href: Href }

export const sessionsTabHrefOf = ({ selected }: { selected: string | null }): Href =>
  selected === null ? SESSIONS_HREF : `${SESSIONS_HREF}/${encodeURIComponent(selected)}`

export const sessionOpenOf = ({
  pathname,
  id,
}: {
  pathname: string
  id: string
}): TNavigationAction => {
  const href = sessionsTabHrefOf({ selected: id })
  if (isSessionsPath(pathname)) return { action: ENavigationAction.Replace, href }
  return { action: ENavigationAction.ResetStack, href }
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
  const arrival: TNavigationAction = {
    action: ENavigationAction.Replace,
    href: sessionsTabHrefOf({ selected: id }),
  }
  if (isSessionsPath(pathname)) return [arrival]
  const surfacing: TNavigationAction = {
    action: isTabPath(pathname) ? ENavigationAction.Replace : ENavigationAction.ResetStack,
    href: sessionsTabHrefOf({ selected }),
  }
  return selected === id ? [surfacing] : [surfacing, arrival]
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
