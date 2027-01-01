import { join } from 'node:path'

import {
  ATLAS_HOME_ENV,
  ATLAS_ROUTINE_DIR_ENV,
  SANDBOX_HOME_PATH,
  type ThreadId,
} from '@dltech/atlas-core'

export const THREADS_DIRECTORY_NAME = 'threads'
export const CONTEXT_DIRECTORY_NAME = 'context'
export const IMAGES_DIRECTORY_NAME = 'images'

export const ATLAS_SESSION_DIR_ENV = 'ATLAS_SESSION_DIR'
export const ATLAS_THREAD_DIR_ENV = 'ATLAS_THREAD_DIR'
export const ATLAS_CONTEXT_DIR_ENV = 'ATLAS_CONTEXT_DIR'

export const SESSION_PATH_ENV_NAMES: readonly string[] = [
  ATLAS_SESSION_DIR_ENV,
  ATLAS_THREAD_DIR_ENV,
  ATLAS_CONTEXT_DIR_ENV,
]

export type SessionPaths = {
  home: string
  sessionDir: string
  threadDir: string
  contextDir: string
  imagesDir: string
  routineDir?: string | undefined
}

export type PathEnvironment = Readonly<Record<string, string | undefined>>

export function contextDirOf(home: string = SANDBOX_HOME_PATH): string {
  return join(home, CONTEXT_DIRECTORY_NAME)
}

export function sessionPathsOf(args: {
  threadId: ThreadId
  home?: string | undefined
}): SessionPaths {
  const home = args.home ?? SANDBOX_HOME_PATH
  return {
    home,
    sessionDir: home,
    threadDir: join(home, THREADS_DIRECTORY_NAME, args.threadId),
    contextDir: join(home, CONTEXT_DIRECTORY_NAME),
    imagesDir: join(home, IMAGES_DIRECTORY_NAME),
  }
}

export const sessionEnvironmentOf = (paths: SessionPaths): Record<string, string> => ({
  [ATLAS_SESSION_DIR_ENV]: paths.sessionDir,
  [ATLAS_THREAD_DIR_ENV]: paths.threadDir,
  [ATLAS_CONTEXT_DIR_ENV]: paths.contextDir,
  ...(paths.routineDir === undefined ? {} : { [ATLAS_ROUTINE_DIR_ENV]: paths.routineDir }),
})

export const pathEnvironmentOf = (paths: SessionPaths): Record<string, string> => ({
  [ATLAS_HOME_ENV]: paths.home,
  ...sessionEnvironmentOf(paths),
})

export const shellEnvironmentOf = (args: {
  paths: SessionPaths
  base: Record<string, string>
}): Record<string, string> => ({
  ...args.base,
  ...pathEnvironmentOf(args.paths),
})
