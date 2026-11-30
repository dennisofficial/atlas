import Joi from 'joi'

export interface IContextDevEnv {
  CONTEXT_DEV_API_KEY?: string
}

export const contextDevEnvSchema = {
  CONTEXT_DEV_API_KEY: Joi.string().optional(),
}
