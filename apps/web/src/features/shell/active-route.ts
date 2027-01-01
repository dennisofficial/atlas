import { EAppNav } from './shell-types'

const THREAD_PATH = /^\/threads\/([^/]+)\/?$/
const SESSION_PATH = /^\/sessions\/([^/]+)\/?$/
const NEW_THREAD_SEGMENT = 'new'
const PROJECTS_PATH = /^\/projects(\/|$)/
const ARTIFACTS_PATH = /^\/artifacts(\/|$)/
const ROUTINES_PATH = /^\/routines(\/|$)/
const ROUTINE_PATH = /^\/routines\/([^/]+)\/?$/
const FACTORY_PATH = /^\/factory(\/|$)/
const FACTORY_PROJECT_PATH = /^\/factory\/([^/]+)/

export function activeThreadIdOf(pathname: string): string | null {
  const segment = THREAD_PATH.exec(pathname)?.[1]
  if (segment === undefined || segment === NEW_THREAD_SEGMENT) return null
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

export function activeSessionIdOf(pathname: string): string | null {
  const segment = SESSION_PATH.exec(pathname)?.[1]
  if (segment === undefined) return null
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

export function activeRoutineIdOf(pathname: string): string | null {
  const segment = ROUTINE_PATH.exec(pathname)?.[1]
  if (segment === undefined) return null
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

export function activeFactoryProjectIdOf(pathname: string): string | null {
  const segment = FACTORY_PROJECT_PATH.exec(pathname)?.[1]
  if (segment === undefined) return null
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

export function activeNavOf(pathname: string): EAppNav {
  if (FACTORY_PATH.test(pathname)) return EAppNav.Factory
  if (PROJECTS_PATH.test(pathname)) return EAppNav.Projects
  if (ARTIFACTS_PATH.test(pathname)) return EAppNav.Artifacts
  return ROUTINES_PATH.test(pathname) ? EAppNav.Routines : EAppNav.Threads
}
