import { decodeSettingValue, validateCloudSetting } from '@dltech/atlas-core'
import type { Db } from '@dltech/atlas-db'
import {
  DEFAULT_SANDBOX_PROVIDER,
  ECredentialSource,
  ESandboxProvider,
} from '@dltech/atlas-protocol'
import { z } from 'zod'

import type { PodsEnv } from '../env'
import { BYOK_RETIRED_GAP } from '../runtime/sandbox-not-configured-error'
import type { SandboxCredentials } from '../sandbox/sandbox-provider'
import { platformCredentialsOf } from './platform-credentials'
import { resolveSandboxValues, type SandboxLayerValues } from './sandbox-layers'

export type SandboxConfig =
  | {
      configured: true
      provider: ESandboxProvider
      credentials: SandboxCredentials
      vcpus?: number | undefined
      memoryGb?: number | undefined
      diskGb?: number | undefined
    }
  | { configured: false; provider: ESandboxProvider; gap: string }

export type SandboxPlatform = Pick<PodsEnv, 'agent37'>

export type SandboxConfigSource = {
  read(args: { sessionId: string }): Promise<SandboxConfig>
}

export class SessionNotFoundError extends Error {
  constructor(public readonly sessionId: string) {
    super(`session ${sessionId} not found`)
    this.name = 'SessionNotFoundError'
  }
}

const SANDBOX_VCPUS_KEY = 'sandbox.vcpus'
const SANDBOX_MEMORY_GB_KEY = 'sandbox.memoryGb'
const SANDBOX_DISK_GB_KEY = 'sandbox.diskGb'

const EMPTY_LAYER: SandboxLayerValues = {
  vcpus: undefined,
  memoryGb: undefined,
  diskGb: undefined,
}

const sandboxProviderOf = (pinned: string | null | undefined): ESandboxProvider => {
  const value = pinned?.trim() ?? ''
  if (value === '') return DEFAULT_SANDBOX_PROVIDER
  const parsed = z.nativeEnum(ESandboxProvider).safeParse(value)
  return parsed.success ? parsed.data : DEFAULT_SANDBOX_PROVIDER
}

const sandboxOf = (args: {
  provider: ESandboxProvider
  credentialSource: string
  vcpus: number | undefined
  memoryGb: number | undefined
  diskGb: number | undefined
  platform: SandboxPlatform
}): SandboxConfig => {
  if (args.credentialSource !== ECredentialSource.Platform) {
    return { configured: false, provider: args.provider, gap: BYOK_RETIRED_GAP }
  }
  const credentials = platformCredentialsOf({ env: args.platform })
  if ('configured' in credentials) {
    return { configured: false, provider: args.provider, gap: credentials.gap }
  }
  return {
    configured: true,
    provider: args.provider,
    credentials,
    ...(args.vcpus === undefined ? {} : { vcpus: args.vcpus }),
    ...(args.memoryGb === undefined ? {} : { memoryGb: args.memoryGb }),
    ...(args.diskGb === undefined ? {} : { diskGb: args.diskGb }),
  }
}

const numberOfStoredSetting = (args: { key: string; stored: string }): number | undefined => {
  if (!validateCloudSetting({ key: args.key, stored: args.stored }).ok) return undefined
  const value = decodeSettingValue(args.stored)
  return typeof value === 'number' ? value : undefined
}

const sandboxValuesOf = async (
  read: (key: string) => Promise<string | undefined>,
): Promise<SandboxLayerValues> => {
  const numberAt = async (key: string): Promise<number | undefined> => {
    const stored = await read(key)
    return stored === undefined ? undefined : numberOfStoredSetting({ key, stored })
  }
  const [vcpus, memoryGb, diskGb] = await Promise.all([
    numberAt(SANDBOX_VCPUS_KEY),
    numberAt(SANDBOX_MEMORY_GB_KEY),
    numberAt(SANDBOX_DISK_GB_KEY),
  ])
  return { vcpus, memoryGb, diskGb }
}

const personalSandboxValuesOf = (args: { db: Db; userId: string }) =>
  sandboxValuesOf(async (key) => {
    const row = await args.db.orm.public.UserSetting.where({ userId: args.userId, key })
      .select('value')
      .first()
    return row?.value
  })

const groupSandboxValuesOf = (args: { db: Db; groupId: string | null }) => {
  const { groupId } = args
  if (groupId === null) return Promise.resolve(EMPTY_LAYER)
  return sandboxValuesOf(async (key) => {
    const row = await args.db.orm.public.GroupSetting.where({ groupId, key })
      .select('value')
      .first()
    return row?.value
  })
}

const projectSandboxValuesOf = (
  project: {
    sandboxVcpus: number | null
    sandboxMemoryGb: number | null
    sandboxDiskGb: number | null
  } | null,
): SandboxLayerValues => ({
  vcpus: project?.sandboxVcpus ?? undefined,
  memoryGb: project?.sandboxMemoryGb ?? undefined,
  diskGb: project?.sandboxDiskGb ?? undefined,
})

export const readSandboxConfig = async (args: {
  db: Db
  platform: SandboxPlatform
  sessionId: string
}): Promise<SandboxConfig> => {
  const session = await args.db.orm.public.Session.first({ id: args.sessionId })
  if (session === null) throw new SessionNotFoundError(args.sessionId)
  const project =
    session.projectId === null
      ? null
      : await args.db.orm.public.Project.first({ id: session.projectId })
  const [group, personal] = await Promise.all([
    groupSandboxValuesOf({ db: args.db, groupId: project?.groupId ?? null }),
    personalSandboxValuesOf({ db: args.db, userId: session.userId }),
  ])
  const resolved = resolveSandboxValues([projectSandboxValuesOf(project), group, personal])
  return sandboxOf({
    provider: sandboxProviderOf(session.sandboxProvider),
    credentialSource: session.credentialSource,
    ...resolved,
    platform: args.platform,
  })
}

export const sandboxConfigSourceOf = (args: {
  db: Db
  env: SandboxPlatform
}): SandboxConfigSource => ({
  read: ({ sessionId }) => readSandboxConfig({ db: args.db, platform: args.env, sessionId }),
})
