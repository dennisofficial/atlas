import { httpStatusOf, type ApiClient } from '@dltech/atlas-api-router'
import type { CommandEntry } from '@dltech/atlas-commands'
import { EFilesRoot } from '@dltech/atlas-protocol'
import { OPERATOR_ANSWER_POST_TIMEOUT_MS } from '@dltech/atlas-plugin-operator/client'
import type {
  FilesReadInput,
  FilesReadOutput,
  FilesSearchInput,
  FilesSearchOutput,
  FilesTreeInput,
  FilesTreeOutput,
  MediaConfirmInput,
  MediaConfirmOutput,
  MediaPresignInput,
  MediaPresignOutput,
  MediaUrlInput,
  MediaUrlOutput,
  SessionAnswerMcpTaskInput,
  SessionAnswerMcpTaskOutput,
  SessionArchiveInput,
  SessionArchiveOutput,
  SessionChangesInput,
  SessionChangesOutput,
  SessionCommandInput,
  SessionCommandOutput,
  SessionCreateInput,
  SessionCreateOutput,
  SessionPostInput,
  SessionPostOutput,
  SessionRetryInput,
  SessionRetryOutput,
  SessionStopInput,
  SessionStopMcpTaskInput,
  SessionStopMcpTaskOutput,
  SessionStopOutput,
  SessionSubscribeInput,
  SessionSubscribeOutput,
  SessionUnsubscribeInput,
  SessionUnsubscribeOutput,
  SessionWakeInput,
  SessionWakeOutput,
  SessionWithdrawInput,
  SessionWithdrawOutput,
  ServicesLogInput,
  ServicesLogOutput,
} from '@dltech/atlas-protocol'

import type { AuthRefusal } from './session-client'
import { sessionAccountApiOf, type SessionAccountApi } from './session-account-api'
import { sessionArchiveApiOf, type SessionArchiveApi } from './session-archive-api'
import { sessionArtifactsApiOf, type SessionArtifactsApi } from './session-artifacts-api'
import { sessionGithubApiOf, type SessionGithubApi } from './session-github-api'
import { sessionMcpOauthApiOf, type SessionMcpOauthApi } from './session-mcp-oauth-api'
import { sessionProjectsApiOf, type SessionProjectsApi } from './session-projects-api'

export type {
  ProjectCommitsQuery,
  ProjectCommitsReply,
  ProjectCommitRow,
  ProjectMoveBody,
  ProjectSaveBody,
} from './session-projects-api'

export type OperatorAnswerBody = Parameters<ApiClient['operatorRequests']['answer']['mutate']>[0]
export type PresenceBody = Parameters<ApiClient['notifications']['reportPresence']['mutate']>[0]
export type DraftPutBody = { scope: string; text: string }
export type UploadPresignBody = Parameters<ApiClient['composerUploads']['presign']['mutate']>[0]
export type UploadDownloadBody = Parameters<ApiClient['composerUploads']['download']['mutate']>[0]
export type UploadDownloadReply = Awaited<
  ReturnType<ApiClient['composerUploads']['download']['mutate']>
>
export type UploadPresignReply = Awaited<
  ReturnType<ApiClient['composerUploads']['presign']['mutate']>
>
export type ModelsReply = Awaited<ReturnType<ApiClient['models']['list']['query']>>
export type SkillCatalogueReply = Awaited<ReturnType<ApiClient['skillCatalogue']['list']['query']>>
export type ModelsEntry = ModelsReply['providers'][number]['models'][number]
export type ModelsProvider = ModelsReply['providers'][number]
export type SettingRow = { key: string; value: string }
export type SettingWriteBody = Parameters<ApiClient['settings']['set']['mutate']>[0]
export type SettingRemoveBody = Parameters<ApiClient['settings']['remove']['mutate']>[0]
export type SecretPutBody = Parameters<ApiClient['secrets']['set']['mutate']>[0]
export type SecretNameBody = Parameters<ApiClient['secrets']['remove']['mutate']>[0]
export type SigningKeyStatus = Awaited<ReturnType<ApiClient['sshSigningKey']['status']['query']>>
export type McpOauthServer = Awaited<
  ReturnType<ApiClient['mcpOauth']['servers']['query']>
>['servers'][number]
export type SpeechSynthesizeBody = Parameters<ApiClient['speech']['synthesize']['mutate']>[0]
export type SpeechSynthesizeReply = Awaited<ReturnType<ApiClient['speech']['synthesize']['mutate']>>

export type {
  AccountCreateInput,
  AccountRow,
  ActiveAccount,
  ActiveAccountInput,
  ProviderSignInBegin,
  ProviderSignInBeginInput,
  ProviderSignInCompleteInput,
  ProviderSignInPoll,
  ProviderSignInPollInput,
  SetActiveAccountInput,
} from './session-account-api'
export type { GithubDeviceCodes, GithubPollResult, GithubState } from './session-github-api'

export type {
  ArtifactDataKeyBody,
  ArtifactDataListBody,
  ArtifactDataRow,
  ArtifactDataSetBody,
  ArtifactDataValue,
  ArtifactRow,
} from './session-artifacts-api'

export type {
  McpOauthBeginForSessionInput,
  McpOauthBeginForSessionResult,
  McpOauthBeginInput,
  McpOauthBeginResult,
} from './session-mcp-oauth-api'

export type SessionApi = SessionMcpOauthApi &
  SessionProjectsApi &
  SessionArchiveApi &
  SessionArtifactsApi &
  SessionAccountApi &
  SessionGithubApi & {
    post(input: SessionPostInput): Promise<SessionPostOutput>
    archive(input: SessionArchiveInput): Promise<SessionArchiveOutput>
    withdraw(input: SessionWithdrawInput): Promise<SessionWithdrawOutput>
    stop(input: SessionStopInput): Promise<SessionStopOutput>
    stopMcpTask(input: SessionStopMcpTaskInput): Promise<SessionStopMcpTaskOutput>
    answerMcpTask(input: SessionAnswerMcpTaskInput): Promise<SessionAnswerMcpTaskOutput>
    retry(input: SessionRetryInput): Promise<SessionRetryOutput>
    wakePod(input: SessionWakeInput): Promise<SessionWakeOutput>
    answerOperator(input: OperatorAnswerBody): Promise<void>
    presignMedia(input: MediaPresignInput): Promise<MediaPresignOutput>
    confirmMedia(input: MediaConfirmInput): Promise<MediaConfirmOutput>
    mediaUrl(input: MediaUrlInput): Promise<MediaUrlOutput>
    presignUpload(input: UploadPresignBody): Promise<UploadPresignReply>
    downloadUpload(input: UploadDownloadBody): Promise<UploadDownloadReply>
    discardUpload(pathname: string): Promise<void>
    loadDraft(scope: string): Promise<string | null>
    saveDraft(input: { scope: string; text: string }): Promise<void>
    clearDraft(scope: string): Promise<void>
    treeFiles(input: FilesTreeInput): Promise<FilesTreeOutput>
    searchFiles(input: FilesSearchInput): Promise<FilesSearchOutput>
    readFile(input: FilesReadInput): Promise<FilesReadOutput>
    browseContext(input: FilesTreeInput): Promise<FilesTreeOutput>
    readContext(input: FilesReadInput): Promise<FilesReadOutput>
    createSession(input: SessionCreateInput): Promise<SessionCreateOutput>
    listModels(): Promise<ModelsReply>
    runCommand(input: SessionCommandInput): Promise<SessionCommandOutput>
    commands(): Promise<readonly CommandEntry[]>
    skills(): Promise<SkillCatalogueReply['skills']>
    subscribe(input: SessionSubscribeInput): Promise<SessionSubscribeOutput>
    unsubscribe(input: SessionUnsubscribeInput): Promise<SessionUnsubscribeOutput>
    changes(input: SessionChangesInput): Promise<SessionChangesOutput>
    logService(input: ServicesLogInput): Promise<ServicesLogOutput>
    reportPresence(input: PresenceBody): Promise<void>
    synthesizeSpeech(input: SpeechSynthesizeBody): Promise<SpeechSynthesizeReply>
    listSettings(): Promise<readonly SettingRow[]>
    setSetting(input: SettingWriteBody): Promise<void>
    removeSetting(input: SettingRemoveBody): Promise<void>
    secretNames(): Promise<readonly string[]>
    putSecret(input: SecretPutBody): Promise<void>
    removeSecret(input: SecretNameBody): Promise<void>
    signingKeyStatus(): Promise<SigningKeyStatus>
    registerSigningKey(input: { privateKey: string }): Promise<SigningKeyStatus>
    revokeSigningKey(): Promise<void>
    mcpServers(): Promise<readonly McpOauthServer[]>
  }

const authStatusOf = (failure: unknown): AuthRefusal | null => {
  const status = httpStatusOf(failure)
  return status === 401 || status === 403 ? status : null
}

export const sessionApiOf = (args: {
  api: ApiClient
  onAuthLost: (status: AuthRefusal) => void
}): SessionApi => {
  const guarded = async <T>(run: () => Promise<T>): Promise<T> => {
    try {
      return await run()
    } catch (failure) {
      const status = authStatusOf(failure)
      if (status !== null) args.onAuthLost(status)
      throw failure
    }
  }

  return {
    post: (input) => guarded(() => args.api.sessions.post.mutate(input)),
    archive: (input) => guarded(() => args.api.sessions.archive.mutate(input)),
    withdraw: (input) => guarded(() => args.api.sessions.withdraw.mutate(input)),
    stop: (input) => guarded(() => args.api.sessions.stop.mutate(input)),
    stopMcpTask: (input) => guarded(() => args.api.sessions.stopMcpTask.mutate(input)),
    answerMcpTask: (input) => guarded(() => args.api.sessions.answerMcpTask.mutate(input)),
    retry: (input) => guarded(() => args.api.sessions.retry.mutate(input)),
    wakePod: (input) => guarded(() => args.api.sessions.wakePod.mutate(input)),
    answerOperator: (input) =>
      guarded(() =>
        args.api.operatorRequests.answer.mutate(input, {
          signal: AbortSignal.timeout(OPERATOR_ANSWER_POST_TIMEOUT_MS),
        }),
      ),
    presignMedia: (input) => guarded(() => args.api.media.presign.mutate(input)),
    confirmMedia: (input) => guarded(() => args.api.media.confirm.mutate(input)),
    mediaUrl: (input) => guarded(() => args.api.media.url.query(input)),
    presignUpload: (input) => guarded(() => args.api.composerUploads.presign.mutate(input)),
    downloadUpload: (input) => guarded(() => args.api.composerUploads.download.mutate(input)),
    discardUpload: async (pathname) => {
      await guarded(() => args.api.composerUploads.discard.mutate({ pathname }))
    },
    loadDraft: async (scope) => {
      const reply = await guarded(() => args.api.sessionDrafts.get.query({ sessionId: scope }))
      return reply.draft?.text ?? null
    },
    saveDraft: async (input) => {
      const current = await guarded(() =>
        args.api.sessionDrafts.get.query({ sessionId: input.scope }),
      )
      await guarded(() =>
        args.api.sessionDrafts.put.mutate({
          sessionId: input.scope,
          text: input.text,
          attachments: current.draft?.attachments ?? [],
        }),
      )
    },
    clearDraft: async (scope) => {
      await guarded(() => args.api.sessionDrafts.clear.mutate({ sessionId: scope }))
    },
    treeFiles: (input) => guarded(() => args.api.files.tree.query(input)),
    searchFiles: (input) => guarded(() => args.api.files.search.query(input)),
    readFile: (input) => guarded(() => args.api.files.read.query(input)),
    browseContext: (input) =>
      guarded(() => args.api.files.tree.query({ ...input, root: EFilesRoot.Context })),
    readContext: (input) =>
      guarded(() => args.api.files.read.query({ ...input, root: EFilesRoot.Context })),
    createSession: (input) => guarded(() => args.api.sessions.create.mutate(input)),
    listModels: () => guarded(() => args.api.models.list.query()),
    runCommand: (input) => guarded(() => args.api.sessions.command.mutate(input)),
    commands: async () => {
      const reply = await guarded(() => args.api.sessions.commands.query({}))
      return reply.commands
    },
    skills: async () => {
      const reply = await guarded(() => args.api.skillCatalogue.list.query({}))
      return reply.skills
    },
    subscribe: (input) => guarded(() => args.api.sessions.subscribe.mutate(input)),
    unsubscribe: (input) => guarded(() => args.api.sessions.unsubscribe.mutate(input)),
    changes: (input) => guarded(() => args.api.sessions.changes.query(input)),
    logService: (input) => guarded(() => args.api.services.log.query(input)),
    reportPresence: async (input) => {
      try {
        await guarded(() => args.api.notifications.reportPresence.mutate(input))
      } catch {
        return
      }
    },
    synthesizeSpeech: (input) => guarded(() => args.api.speech.synthesize.mutate(input)),
    listSettings: async () => {
      const reply = await guarded(() => args.api.settings.list.query())
      return reply.settings
    },
    setSetting: async (input) => {
      await guarded(() => args.api.settings.set.mutate(input))
    },
    removeSetting: async (input) => {
      await guarded(() => args.api.settings.remove.mutate(input))
    },
    secretNames: async () => {
      const reply = await guarded(() => args.api.secrets.details.query())
      return reply.secrets.map((secret) => secret.name)
    },
    putSecret: async (input) => {
      await guarded(() => args.api.secrets.set.mutate(input))
    },
    removeSecret: async (input) => {
      await guarded(() => args.api.secrets.remove.mutate(input))
    },
    signingKeyStatus: () => guarded(() => args.api.sshSigningKey.status.query()),
    registerSigningKey: (input) => guarded(() => args.api.sshSigningKey.register.mutate(input)),
    revokeSigningKey: async () => {
      await guarded(() => args.api.sshSigningKey.revoke.mutate())
    },
    mcpServers: async () => {
      const reply = await guarded(() => args.api.mcpOauth.servers.query({}))
      return reply.servers
    },
    ...sessionProjectsApiOf({ api: args.api, guarded }),
    ...sessionArchiveApiOf({ api: args.api, guarded }),
    ...sessionGithubApiOf({ api: args.api, guarded }),
    ...sessionAccountApiOf({ api: args.api, guarded }),
    ...sessionMcpOauthApiOf({ api: args.api, guarded }),
    ...sessionArtifactsApiOf({ api: args.api, guarded }),
  }
}
