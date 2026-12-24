import { repoNameOfRemoteUrl } from './repo-name'

export const SANDBOX_VOLUME_PATH = '/atlas'
export const SANDBOX_HOME_PATH = `${SANDBOX_VOLUME_PATH}/home`
export const WORKSPACES_PATH = `${SANDBOX_VOLUME_PATH}/workspaces`
export const NO_REPO_WORKSPACE_PATH = `${WORKSPACES_PATH}/workspace`

export const workspaceDirectoryOf = (args: { remoteUrl: string | null }): string =>
  args.remoteUrl === null
    ? NO_REPO_WORKSPACE_PATH
    : `${WORKSPACES_PATH}/${repoNameOfRemoteUrl(args.remoteUrl)}`
