import { activeNavOf, activeThreadIdOf } from './active-route'
import { EAppNav } from './shell-types'

export enum EShellBar {
  Global = 'global',
  Thread = 'thread',
  Page = 'page',
}

const NAVS_WITH_THEIR_OWN_HEADER: readonly EAppNav[] = [EAppNav.Factory, EAppNav.Routines]

export function shellBarOf(pathname: string): EShellBar {
  if (NAVS_WITH_THEIR_OWN_HEADER.includes(activeNavOf(pathname))) return EShellBar.Page
  return activeThreadIdOf(pathname) === null ? EShellBar.Global : EShellBar.Thread
}
