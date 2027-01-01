import { EContextThreadKind, EPublisher, type RotationSettings } from '@dltech/atlas-core'
import { LogPort } from '@dltech/atlas-observability'
import { z } from 'zod'

import type { ConfigSource } from '../config/agent-host-config'
import { fakeModelSourceOf } from './model-source'
import { rigRoutineRunOf } from './rig-routine-folder'

export class JsonLog extends LogPort {
  record(entry: Parameters<LogPort['record']>[0]): void {
    console.log(JSON.stringify(entry))
  }
}

const thresholdsSchema = z.object({ nudgeAtTokens: z.number(), rotateAtTokens: z.number() })

const rotationSchema = z.object({
  autoRotateAtPercent: z.number(),
  autoRotateEnabled: z.boolean().optional(),
  summary: z.object({ enabled: z.boolean(), atTokens: z.number() }).optional(),
  sessionKind: z.enum(EContextThreadKind).optional(),
  main: thresholdsSchema.optional(),
  subAgent: thresholdsSchema.optional(),
  teammate: thresholdsSchema.optional(),
})

const rotationOf = (raw: string | undefined): RotationSettings =>
  raw === undefined ? { autoRotateAtPercent: 85 } : rotationSchema.parse(JSON.parse(raw))

const botWorkspace = {
  publisher: EPublisher.AtlasBot,
  remoteUrl: 'https://github.com/acme/widgets.git',
}

const publishingFromEnv = () =>
  process.env.RIG_ATLAS_BOT === '1'
    ? botWorkspace
    : { publisher: undefined, remoteUrl: process.env.REMOTE_URL ?? null }

export const testSource = (): ConfigSource => ({
  read: async ({ sessionId }) => {
    const model = { configured: false as const, gap: 'scripted model in test' }
    const { publisher, remoteUrl } = publishingFromEnv()
    return {
      userId: 'user-1',
      projectId: 'proj-1',
      ...(publisher === undefined ? {} : { publisher }),
      ...rigRoutineRunOf(sessionId),
      model,
      models: fakeModelSourceOf(model),
      classifier: { on: false, reason: 'no classifier model is set' },
      rotation: rotationOf(process.env.ROTATION_SETTINGS),
      sandbox: {
        configured: true,
        credentials: { apiKey: 'test-key' },
      },
      workspace: {
        remoteUrl,
        baseBranch: null,
        additionalRepos: [],
        setupScript: process.env.SETUP_SCRIPT ?? '',
      },
      skills: [],
    }
  },
  models: async () => fakeModelSourceOf({ configured: false, gap: 'scripted model in test' }),
})
