import { activeNavOf, activeThreadIdOf } from './active-route'
import { EAppNav } from './shell-types'

export enum EShellBar {
  Global = 'global',
  Thread = 'thread',
  Page = 'page',
}

export function shellBarOf(pathname: string): EShellBar {
  if (activeNavOf(pathname) === EAppNav.Factory) return EShellBar.Page
  return activeThreadIdOf(pathname) === null ? EShellBar.Global : EShellBar.Thread
}
