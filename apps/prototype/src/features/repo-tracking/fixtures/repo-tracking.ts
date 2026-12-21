export interface PolledRepo {
  projectId: string
  repoFullName: string
  installUrl: string
}

export const INSTALL_URL = 'https://github.com/apps/atlas-app/installations/new'

export const POLLED_REPOS: PolledRepo[] = [
  { projectId: 'atlas', repoFullName: 'dennisofficial/atlas', installUrl: INSTALL_URL },
]
