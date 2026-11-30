import { db } from '@dltech/atlas-db'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import { encodeSettingValue } from '@dltech/atlas-core'
import { ECredentialSource } from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import { readSandboxConfig, sandboxConfigOf, type SandboxPlatform } from '../sandbox-config'

useTestDatabase()

const PLATFORM: SandboxPlatform = {
  agent37: { apiKey: 'key', template: 'template', resources: { cpu: 2, memory: 4, disk: 20 } },
}

type Seed = {
  personal?: Record<string, number>
  group?: Record<string, number>
  project?: { sandboxVcpus?: number; sandboxMemoryGb?: number; sandboxDiskGb?: number }
}

const seedSession = async (seed: Seed): Promise<string> => {
  await seedUser({ db, id: 'user-a' })
  const group = await db.orm.public.ProjectGroup.create({ userId: 'user-a', name: 'group' })
  const project = await db.orm.public.Project.create({
    name: 'project',
    ownerUserId: 'user-a',
    groupId: group.id,
    ...seed.project,
  })
  for (const [key, value] of Object.entries(seed.personal ?? {})) {
    await db.orm.public.UserSetting.create({
      id: `us-${key}`,
      userId: 'user-a',
      key,
      value: encodeSettingValue(value),
    })
  }
  for (const [key, value] of Object.entries(seed.group ?? {})) {
    await db.orm.public.GroupSetting.create({
      id: `gs-${key}`,
      groupId: group.id,
      key,
      value: encodeSettingValue(value),
    })
  }
  await db.orm.public.Session.create({
    id: 'ses-1',
    userId: 'user-a',
    projectId: project.id,
    mainThreadId: 'thr-1',
    nextInboxId: 1,
    modelRef: 'anthropic/claude-haiku-4-5',
    modelEffort: 'medium',
    modelFast: false,
    credentialSource: ECredentialSource.Platform,
    createdAt: new Date('2026-11-09T00:00:00Z'),
  })
  return 'ses-1'
}

const sizeOf = async (seed: Seed) => {
  const config = await readSandboxConfig({
    db,
    platform: PLATFORM,
    sessionId: await seedSession(seed),
  })
  if (!config.configured) throw new Error('sandbox not configured')
  return { vcpus: config.vcpus, memoryGb: config.memoryGb, diskGb: config.diskGb }
}

describe('readSandboxConfig layers', () => {
  it('applies a group size and disk when the project sets none', async () => {
    expect(
      await sizeOf({
        group: { 'sandbox.vcpus': 8, 'sandbox.memoryGb': 16, 'sandbox.diskGb': 100 },
      }),
    ).toEqual({ vcpus: 8, memoryGb: 16, diskGb: 100 })
  })

  it('lets the group win over personal', async () => {
    expect(
      await sizeOf({
        personal: { 'sandbox.vcpus': 2, 'sandbox.memoryGb': 4, 'sandbox.diskGb': 20 },
        group: { 'sandbox.vcpus': 8, 'sandbox.memoryGb': 16, 'sandbox.diskGb': 100 },
      }),
    ).toEqual({ vcpus: 8, memoryGb: 16, diskGb: 100 })
  })

  it('lets the project win over the group', async () => {
    expect(
      await sizeOf({
        group: { 'sandbox.vcpus': 8, 'sandbox.memoryGb': 16, 'sandbox.diskGb': 100 },
        project: { sandboxVcpus: 4, sandboxMemoryGb: 8, sandboxDiskGb: 50 },
      }),
    ).toEqual({ vcpus: 4, memoryGb: 8, diskGb: 50 })
  })

  it('falls back to personal for what the group leaves unset and keeps memory paired', async () => {
    expect(
      await sizeOf({
        personal: { 'sandbox.vcpus': 2, 'sandbox.memoryGb': 4, 'sandbox.diskGb': 20 },
        group: { 'sandbox.diskGb': 100 },
      }),
    ).toEqual({ vcpus: 2, memoryGb: 4, diskGb: 100 })
  })
})

describe('sandboxConfigOf', () => {
  const settingsOf = (values: Record<string, number>): ReadonlyMap<string, string> =>
    new Map(Object.entries(values).map(([key, value]) => [key, encodeSettingValue(value)]))

  const configOf = (args: {
    project?: {
      sandboxVcpus: number | null
      sandboxMemoryGb: number | null
      sandboxDiskGb: number | null
    }
    group?: Record<string, number>
    personal?: Record<string, number>
  }) =>
    sandboxConfigOf({
      credentialSource: ECredentialSource.Platform,
      project: args.project ?? null,
      groupSettings: settingsOf(args.group ?? {}),
      personalSettings: settingsOf(args.personal ?? {}),
      platform: PLATFORM,
    })

  it('resolves project over group over personal from rows already read', () => {
    expect(
      configOf({
        project: { sandboxVcpus: 4, sandboxMemoryGb: 8, sandboxDiskGb: null },
        group: { 'sandbox.diskGb': 100 },
        personal: { 'sandbox.diskGb': 20 },
      }),
    ).toMatchObject({ configured: true, vcpus: 4, memoryGb: 8, diskGb: 100 })
  })

  it('ignores a stored size the platform does not offer', () => {
    const config = configOf({ personal: { 'sandbox.vcpus': 3 } })
    expect(config.configured).toBe(true)
    expect(config).not.toHaveProperty('vcpus')
  })

  it('reports a gap for a session that is not on platform credentials', () => {
    expect(
      sandboxConfigOf({
        credentialSource: 'byok',
        project: null,
        groupSettings: new Map(),
        personalSettings: new Map(),
        platform: PLATFORM,
      }),
    ).toMatchObject({ configured: false })
  })
})
