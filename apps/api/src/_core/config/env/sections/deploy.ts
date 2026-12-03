import Joi from 'joi'

export interface IDeployEnv {
  ATLAS_APP_VERSION?: string | undefined
  RENDER_GIT_COMMIT?: string | undefined
  VERCEL_GIT_COMMIT_SHA?: string | undefined
}

export const deployEnvSchema = {
  ATLAS_APP_VERSION: Joi.string().allow('').optional(),
  RENDER_GIT_COMMIT: Joi.string().allow('').optional(),
  VERCEL_GIT_COMMIT_SHA: Joi.string().allow('').optional(),
}
