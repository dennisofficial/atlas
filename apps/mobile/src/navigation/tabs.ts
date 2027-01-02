export enum EAppTab {
  Sessions = 'sessions',
  Routines = 'routines',
  Factory = 'factory',
  Projects = 'projects',
  Artifacts = 'artifacts',
}

export type TAppTabItem = { tab: EAppTab; label: string; href: string }

export const SESSIONS_HREF = '/sessions'

export const APP_TAB_ITEMS: Record<EAppTab, TAppTabItem> = {
  [EAppTab.Sessions]: { tab: EAppTab.Sessions, label: 'Sessions', href: SESSIONS_HREF },
  [EAppTab.Routines]: { tab: EAppTab.Routines, label: 'Routines', href: '/routines' },
  [EAppTab.Factory]: { tab: EAppTab.Factory, label: 'Factory', href: '/factory' },
  [EAppTab.Projects]: { tab: EAppTab.Projects, label: 'Projects', href: '/projects' },
  [EAppTab.Artifacts]: { tab: EAppTab.Artifacts, label: 'Artifacts', href: '/artifacts' },
}

const pathnameOf = (pathname: string): string => {
  const trimmed = pathname.replace(/\/+$/, '')
  return trimmed === '' ? '/' : trimmed
}

const isWithin = ({ pathname, href }: { pathname: string; href: string }): boolean => {
  const path = pathnameOf(pathname)
  return path === href || path.startsWith(`${href}/`)
}

export const isSessionsPath = (pathname: string): boolean =>
  isWithin({ pathname, href: SESSIONS_HREF })

export const isTabPath = (pathname: string): boolean =>
  Object.values(APP_TAB_ITEMS).some(({ href }) => isWithin({ pathname, href }))
