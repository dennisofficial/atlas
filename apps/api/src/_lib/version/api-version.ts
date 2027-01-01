import manifest from '../../../package.json'
import type { IDeployEnv } from '../../_core/config/env/sections/deploy'

const COMMIT_LENGTH = 7
const FULL_COMMIT = /^[0-9a-f]{40}$/

const nonEmpty = (value: string | undefined): string | undefined =>
  value === undefined || value.length === 0 ? undefined : value

const shortCommitOf = (value: string | undefined): string | undefined => {
  const stamp = nonEmpty(value)
  if (stamp === undefined) return undefined
  return FULL_COMMIT.test(stamp) ? stamp.slice(0, COMMIT_LENGTH) : stamp
}

export const deployEnvOf = (env: {
  get(key: keyof IDeployEnv): string | undefined
}): IDeployEnv => ({
  ATLAS_APP_VERSION: env.get('ATLAS_APP_VERSION'),
  RENDER_GIT_COMMIT: env.get('RENDER_GIT_COMMIT'),
  VERCEL_GIT_COMMIT_SHA: env.get('VERCEL_GIT_COMMIT_SHA'),
})

const deployStampOf = (deploy: IDeployEnv): string | undefined =>
  shortCommitOf(deploy.ATLAS_APP_VERSION) ??
  nonEmpty(deploy.RENDER_GIT_COMMIT)?.slice(0, COMMIT_LENGTH) ??
  nonEmpty(deploy.VERCEL_GIT_COMMIT_SHA)?.slice(0, COMMIT_LENGTH)

export const isDeployedBuild = (deploy: IDeployEnv): boolean => deployStampOf(deploy) !== undefined

/** The running API build: a deploy stamp first, then its commit, then the package version. */
export const apiVersion = (deploy: IDeployEnv): string => deployStampOf(deploy) ?? manifest.version
