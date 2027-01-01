import type { PodsEnv } from '@dltech/atlas-pods/env'
import type { SecretCipher } from '@dltech/atlas-pods/config/secret-cipher'
import { sandboxConfigOf, SessionNotFoundError } from '@dltech/atlas-pods/config/sandbox-config'
import type { Db } from '@dltech/atlas-db'
import { publisherOf } from '@dltech/atlas-core'
import { z } from 'zod'

import type { AgentHostConfig, ConfigSource, WorkspaceConfig } from './agent-host-config'
import { classifierConfigOf } from './classifier-config'
import { rotationConfigOf } from './rotation-config'
import {
  modelSourceOf,
  type ActiveAccountRow,
  type AccountRow,
  type ModelSource,
} from './model-config'
import { mergedSettingsOf, settingLayersOf } from './scoped-settings'
import { sessionModelRowsOf } from './session-model-rows'
import { skillIndexOf } from './skill-index'

export { SessionNotFoundError }

type ModelChoiceRow = {
  modelRef: string
  modelEffort: string
  modelFast: boolean
  credentialSource: string
}

const repoSchema = z.object({ repo: z.string().min(1), branch: z.string().min(1).optional() })

type ProjectRow = {
  groupId: string | null
  repo: string | null
  baseBranch: string | null
  additionalRepos: unknown
  setupScript: string
  sandboxVcpus: number | null
  sandboxMemoryGb: number | null
  sandboxDiskGb: number | null
}

const workspaceOf = (project: ProjectRow | null): WorkspaceConfig => {
  if (project === null)
    return { remoteUrl: null, baseBranch: null, additionalRepos: [], setupScript: '' }
  return {
    remoteUrl: project.repo === null ? null : `https://github.com/${project.repo}.git`,
    baseBranch: project.baseBranch,
    additionalRepos: z.array(repoSchema).catch([]).parse(project.additionalRepos),
    setupScript: project.setupScript,
  }
}

export const sessionModelSourceOf = async (args: {
  db: Db
  cipher: SecretCipher
  sessionId: string
}): Promise<{ userId: string; models: ModelSource }> => {
  const rows = await sessionModelRowsOf({ db: args.db, sessionId: args.sessionId })
  if (rows === null) throw new SessionNotFoundError(args.sessionId)
  const models = modelSourceOf({
    cipher: args.cipher,
    accounts: rows.accounts,
    activeAccounts: rows.activeAccounts,
    settings: rows.settings,
    session: rows.session,
  })
  return { userId: rows.userId, models }
}

export class ConfigReader implements ConfigSource {
  private readonly now: () => number

  constructor(
    private readonly args: {
      db: Db
      cipher: SecretCipher
      platform: Pick<PodsEnv, 'agent37'>
      now?: (() => number) | undefined
    },
  ) {
    this.now = args.now ?? Date.now
  }

  async read({ sessionId }: { sessionId: string }): Promise<AgentHostConfig> {
    const { db } = this.args
    const session = await db.orm.public.Session.first({ id: sessionId })
    if (session === null) throw new SessionNotFoundError(sessionId)
    const { userId, projectId } = session
    const [project, accounts, activeAccounts, layers, skills] = await Promise.all([
      this.projectOf(projectId),
      db.orm.public.AgentAccount.where({ userId }).all(),
      db.orm.public.ActiveAccount.where({ userId }).all(),
      settingLayersOf({ db, userId, projectId }),
      skillIndexOf({ db, userId, projectId }),
    ])
    const settings = mergedSettingsOf(layers)
    const sandbox = sandboxConfigOf({
      credentialSource: session.credentialSource,
      project,
      groupSettings: layers.group,
      personalSettings: layers.user,
      platform: this.args.platform,
    })
    const models = this.modelSourceFor({ session, accounts, activeAccounts, settings })
    return {
      userId,
      projectId,
      publisher: publisherOf(session.publisher),
      ...(session.routineId === null
        ? {}
        : {
            routineRun: {
              routineId: session.routineId,
              snapshot: `${session.createdAt.toISOString()}-${session.id}`,
            },
          }),
      model: models.main.config,
      models,
      classifier: classifierConfigOf({
        cipher: this.args.cipher,
        accounts,
        activeAccounts,
        settings,
      }),
      rotation: rotationConfigOf({ settings, session }),
      workspace: workspaceOf(project),
      sandbox,
      podSize: {
        desiredVcpus: session.podDesiredVcpus ?? undefined,
        desiredMemoryGb: session.podDesiredMemoryGb ?? undefined,
        generation: session.podSizeGeneration,
      },
      skills,
    }
  }

  async models({ sessionId }: { sessionId: string }): Promise<ModelSource> {
    const read = await sessionModelSourceOf({
      db: this.args.db,
      cipher: this.args.cipher,
      sessionId,
    })
    return read.models
  }

  private modelSourceFor(args: {
    session: ModelChoiceRow
    accounts: readonly AccountRow[]
    activeAccounts: readonly ActiveAccountRow[]
    settings: ReadonlyMap<string, string>
  }): ModelSource {
    const { session } = args
    return modelSourceOf({
      cipher: this.args.cipher,
      accounts: args.accounts,
      activeAccounts: args.activeAccounts,
      settings: args.settings,
      session: { ref: session.modelRef, effort: session.modelEffort, fast: session.modelFast },
    })
  }

  private async projectOf(projectId: string | null): Promise<ProjectRow | null> {
    if (projectId === null) return null
    return await this.args.db.orm.public.Project.first({ id: projectId })
  }
}
