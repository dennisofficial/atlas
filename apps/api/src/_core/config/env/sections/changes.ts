import Joi from 'joi'

export interface IChangesEnv {
  CHANGES_S3_BUCKET?: string
  CHANGES_S3_PREFIX?: string
  CONTEXT_S3_PREFIX?: string
}

export const changesEnvSchema = {
  CHANGES_S3_BUCKET: Joi.string().optional(),
  CHANGES_S3_PREFIX: Joi.string()
    .pattern(/^[a-z0-9][a-z0-9-]*$/)
    .default('worktree-changes'),
  CONTEXT_S3_PREFIX: Joi.string()
    .pattern(/^[a-z0-9][a-z0-9-]*$/)
    .default('context-files'),
}
