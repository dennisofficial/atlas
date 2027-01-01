import type { EEffort, EPublisher, ModelRef } from '@dltech/atlas-core'
import type { ClassifierConfig } from '@dltech/atlas-classifier'
import type { SandboxConfig } from '@dltech/atlas-pods/config/sandbox-config'

import type { ModelSource } from './model-config'
import type { RotationConfig } from './rotation-config'

export type ModelCredential =
  | { kind: 'oauth'; connectionId: string }
  | { kind: 'api-key'; apiKey: string }

export type ModelConfig =
  | {
      configured: true
      ref: ModelRef
      effort: EEffort
      fast: boolean
      accountId: string
      credential: ModelCredential
    }
  | { configured: false; gap: string; unavailable?: ModelRef | undefined }

export type WorkspaceRepo = { repo: string; branch?: string | undefined }

export type WorkspaceConfig = {
  remoteUrl: string | null
  baseBranch: string | null
  additionalRepos: WorkspaceRepo[]
  setupScript: string
}

export type SkillScope = 'user' | 'group' | 'project'

export type { SandboxConfig } from '@dltech/atlas-pods/config/sandbox-config'

export type SkillIndexEntry = { name: string; description: string; scope: SkillScope }

export type RoutineRun = { routineId: string; snapshot: string; hasKpis: boolean }

export type AgentHostConfig = {
  userId: string
  projectId: string | null
  publisher?: EPublisher | undefined
  routineRun?: RoutineRun | undefined
  model: ModelConfig
  models: ModelSource
  classifier: ClassifierConfig
  rotation: RotationConfig
  workspace: WorkspaceConfig
  sandbox: SandboxConfig
  podSize?:
    | {
        desiredVcpus: number | undefined
        desiredMemoryGb: number | undefined
        generation: number
      }
    | undefined
  skills: SkillIndexEntry[]
}

export type ConfigSource = {
  read(args: { sessionId: string }): Promise<AgentHostConfig>
  models(args: { sessionId: string }): Promise<ModelSource>
}
