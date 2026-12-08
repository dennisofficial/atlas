import Joi from 'joi'

export interface IAppStoreConnectEnv {
  ASC_KEY_ID?: string
  ASC_ISSUER_ID?: string
  ASC_PRIVATE_KEY?: string
}

export const appStoreConnectEnvSchema = {
  ASC_KEY_ID: Joi.string().optional(),
  ASC_ISSUER_ID: Joi.string().optional(),
  ASC_PRIVATE_KEY: Joi.string().optional(),
}
