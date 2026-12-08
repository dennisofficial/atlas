import Joi from 'joi'
import type { IAuthEnv } from './sections/auth'
import { authEnvSchema } from './sections/auth'
import type { IBlobEnv } from './sections/blob'
import { blobEnvSchema } from './sections/blob'
import type { IArtifactsEnv } from './sections/artifacts'
import { artifactsEnvSchema } from './sections/artifacts'
import type { IChangesEnv } from './sections/changes'
import { changesEnvSchema } from './sections/changes'
import type { ICloudflareEnv } from './sections/cloudflare'
import { cloudflareEnvSchema } from './sections/cloudflare'
import type { IContextDevEnv } from './sections/context-dev'
import { contextDevEnvSchema } from './sections/context-dev'
import type { ICryptoEnv } from './sections/crypto'
import { cryptoEnvSchema } from './sections/crypto'
import type { IDeployEnv } from './sections/deploy'
import { deployEnvSchema } from './sections/deploy'
import type { IDatabaseEnv } from './sections/database'
import { databaseEnvSchema } from './sections/database'
import type { IEmailEnv } from './sections/email'
import { emailEnvSchema } from './sections/email'
import type { IAppStoreConnectEnv } from './sections/app-store-connect'
import { appStoreConnectEnvSchema } from './sections/app-store-connect'
import type { IGithubEnv } from './sections/github'
import { githubEnvSchema } from './sections/github'
import type { ILoopWatchdogEnv } from './sections/loop-watchdog'
import { loopWatchdogEnvSchema } from './sections/loop-watchdog'
import type { IRedisEnv } from './sections/redis'
import { redisEnvSchema } from './sections/redis'
import type { IRuntimeEnv } from './sections/runtime'
import { runtimeEnvSchema } from './sections/runtime'
import type { ISandboxEnv } from './sections/sandbox'
import { sandboxEnvSchema } from './sections/sandbox'
import type { ITriggerEnv } from './sections/trigger'
import { triggerEnvSchema } from './sections/trigger'
import type { IWebEnv } from './sections/web'
import { webEnvSchema } from './sections/web'
import type { IWebPushEnv } from './sections/web-push'
import { webPushEnvSchema } from './sections/web-push'

export interface IEnvConfig
  extends IRuntimeEnv,
    IAuthEnv,
    IBlobEnv,
    IArtifactsEnv,
    IChangesEnv,
    ICloudflareEnv,
    IContextDevEnv,
    IDatabaseEnv,
    IDeployEnv,
    ICryptoEnv,
    IEmailEnv,
    IGithubEnv,
    IAppStoreConnectEnv,
    ILoopWatchdogEnv,
    IRedisEnv,
    ISandboxEnv,
    ITriggerEnv,
    IWebPushEnv,
    IWebEnv {}

export const envConfigValidation = Joi.object({
  ...runtimeEnvSchema,
  ...authEnvSchema,
  ...blobEnvSchema,
  ...artifactsEnvSchema,
  ...changesEnvSchema,
  ...cloudflareEnvSchema,
  ...contextDevEnvSchema,
  ...databaseEnvSchema,
  ...deployEnvSchema,
  ...cryptoEnvSchema,
  ...emailEnvSchema,
  ...githubEnvSchema,
  ...appStoreConnectEnvSchema,
  ...loopWatchdogEnvSchema,
  ...redisEnvSchema,
  ...sandboxEnvSchema,
  ...triggerEnvSchema,
  ...webPushEnvSchema,
  ...webEnvSchema,
})
