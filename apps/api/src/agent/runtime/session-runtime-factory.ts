import { join } from 'node:path'

import {
  defaultPipeline,
  EModelRole,
  MAX_INLINE_BYTES,
  PLAN_TOOL_NAME,
  SANDBOX_HOME_PATH,
  SUB_AGENT_PROMPT_GROUPS,
  workspaceDirectoryOf,
  type ModelPort,
} from '@dltech/atlas-core'
import { InMemoryToolRegistry, TracedClassifier } from '@dltech/atlas-agent'
import { classifierOf, classifierStatusOf } from '@dltech/atlas-classifier'
import {
  DaemonAgentFileSystemPort,
  DaemonFileSystemPort,
  DaemonProcessPort,
  CONTEXT_FILES_PLACED_MARKER,
  contextFilesPlacerOf,
  outsideCallScope,
  type HostTimers,
  type SessionRuntimeFactory,
} from '@dltech/atlas-host'
import { type LogPort, type ProductAnalytics, type TracePort } from '@dltech/atlas-observability'

import { sessionTraceOf } from './session-trace'
import type { MediaStore } from '@dltech/atlas-media'

import type { MediaSigner } from '../media/media-signer'
import { DbPictureRegistry, pictureStoreOf } from '../media/picture-store'
import { attachmentUrlBinding } from '../media/media-urls'
import { capturedAttachmentsOf } from '../media/captured-attachments'
import { imageSourceReaderOf } from '../media/image-source'
import { normalizeProviderFailure } from '@dltech/atlas-model-runtime'
import type { ModelTokenService } from '../tokens/model-token-service'
import type { GithubTokenReader } from '../tokens/github-token-reader'
import type { SigningKeyReader } from '../tokens/signing-key-reader'
import { messageFileUploadsOf } from '../uploads/message-file-uploads'
import { SandboxSaidUploads } from '../uploads/sandbox-said-uploads'
import { signerUploadBlobs } from '../uploads/upload-blobs'
import type { ConfigSource } from '../config/agent-host-config'
import type { AccessSource } from '../config/access-rows'
import type { CloudConfigStore } from '../config/cloud-config-store'
import type { ProjectPhotoPort } from '../project-photos/project-photo-port'
import type { EnvSecretsSource } from '../config/env-secrets'
import type { ProjectFilesSource } from '../config/project-files'
import { PLATFORM_CREDENTIAL_GAP } from '@dltech/atlas-pods/config/platform-credentials'
import type { SandboxProvider, SandboxTarget } from '@dltech/atlas-pods/sandbox/sandbox-provider'
import { sandboxNameOf } from '@dltech/atlas-pods/sandbox/sandbox-names'
import { SandboxNotConfiguredError } from '@dltech/atlas-pods/runtime/sandbox-not-configured-error'
import { PrepareSteps } from './prepare-steps'
import { prepareControllerOf } from './session-prepare'
import { signingRefresher, signingRewriterOf } from './signing-setup'
import { cloudCheckoutMounterOf, cloudFilesMounterOf } from './cloud-files-mount'
import { gatedFilesOf } from './gated-files'
import { cloudSyncOf, cloudVersionsReaderOf } from './cloud-sync'
import { countRunningShells } from './running-shells'
import { startKeepAlive } from './keep-alive'
import { sandboxWakeWatchOf, wakeTrackerOf } from './sandbox-wake-watch'
import { instanceIdReaderOf } from './instance-id'
import { daemonSessionOf } from './daemon-session'
import { wakeBookkeepingOf, type PodSizingStore } from './wake-bookkeeping'
import { mergeHooks, type ComposedPlugins, type ECloudSetting } from '@dltech/atlas-plugin-sdk'
import type { GithubBot } from '@dltech/atlas-github'
import { agentHostPrompt } from './prompt'
import { sessionHooksOf } from './session-hooks'
import type { ProjectFileOutcome } from './project-files'
import { watchWorkspaceRepos } from './git-watch'
import { ADVISOR_TOOL_NAME, AdvisorTool, type AdvisorModel } from '../agent-tools/advisor-tool'
import { RotateContextTool } from '../agent-tools/rotate-context-tool'
import { TaskWriteTool } from '../agent-tools/task-write'
import { configToolsOf } from './config-tools'
import { daemonToolsOf } from './tools'
import { BrowserTool } from '../browser/browser-tool'
import type { BrowserControl } from '../browser/browser-port'
import { placedBrowserOf } from '../browser/placed-browser'
import { sandboxBrowserOf } from '../browser/sandbox-browser-actor'
import { DaemonShellLauncher } from './daemon-shell-launcher'
import { ShellEnvCell } from './shell-env'
import { publishingOf } from './publishing'
import { envSecretsRefresher } from './env-secrets-refresh'
import { githubTokenRefresher } from './github-token-refresh'
import { pathEnvironmentOf, sessionPathsOf, shellEnvironmentOf } from './session-paths'
import { fastRefusalHandler, type FastRefusalSessions } from './fast-refusal'
import { sessionModelsOf, type SessionModels } from './model-port'
import { modelLabelOf } from '../config/model-labels'
import { podAnalyticsOf, podLifecycleCaptureOf } from './pod-analytics'
import { additionalReposOf, workspaceRepoMap } from './workspace-repo-map'
import { sessionRoutineFolderOf, type RoutineFolderAccess } from './routine-folder'
import { routineKpiPromptsOf } from './prompt-fragments/routine-kpis'
import { routineBacklogHooksOf, type RoutineBacklog } from './routine-backlog'

export { SandboxNotConfiguredError }

export type SessionRuntimeFactoryArgs = {
  config: ConfigSource
  tokens: Pick<ModelTokenService, 'issue'>
  github: Pick<GithubTokenReader, 'read'>
  signingKey?: Pick<SigningKeyReader, 'read'> | undefined
  bot?: GithubBot | undefined
  sandbox: SandboxProvider | null
  daemonSecret: string
  timers: HostTimers
  modelFor?: ((args: { sessionId: string }) => ModelPort) | undefined
  launchDirectory?: string | undefined
  sandboxHome?: string | undefined
  setupDeadlineMs?: number | undefined
  log?: LogPort | undefined
  traceFor?: ((distinctId: string) => TracePort) | undefined
  analytics?: ProductAnalytics | undefined
  pingMs?: number | undefined
  media?: MediaSigner | undefined
  mediaStore?: MediaStore | undefined
  githubFetch?: typeof fetch | undefined
  plugins?: ComposedPlugins | undefined
  configWrites?: CloudConfigStore | undefined
  projectPhotos?: ProjectPhotoPort | undefined
  envSecrets?: EnvSecretsSource | undefined
  access?: AccessSource | undefined
  projectFiles?: ProjectFilesSource | undefined
  cloudVersions?:
    | ((args: { threadId: string }) => Promise<Readonly<Record<ECloudSetting, string>>>)
    | undefined
  terminalStreams?: ((sessionId: string) => number) | undefined
  panelHolds?: ((sessionId: string) => number) | undefined
  sessions?: FastRefusalSessions | undefined
  podSizing?: PodSizingStore | undefined
  browser?: BrowserControl | undefined
  routineFolders?: RoutineFolderAccess | undefined
  routineBacklog?: RoutineBacklog | undefined
}

export const createSessionRuntimeFactory = (
  args: SessionRuntimeFactoryArgs,
): SessionRuntimeFactory => {
  return async ({
    sessionId,
    podSessionId: sandboxSessionId,
    threadId,
    epoch,
    signal,
    spawner,
    preparedOn,
  }) => {
    const config = await args.config.read({ sessionId })
    const launchDirectory =
      args.launchDirectory ?? workspaceDirectoryOf({ remoteUrl: config.workspace.remoteUrl })
    if (config.sandbox.configured === false) {
      throw new SandboxNotConfiguredError(config.sandbox.gap)
    }
    const provider = args.sandbox
    if (provider === null) throw new SandboxNotConfiguredError(PLATFORM_CREDENTIAL_GAP)
    const target: SandboxTarget = {
      sandboxSessionId,
      credentials: config.sandbox.credentials,
    }
    const sandboxName = sandboxNameOf(sandboxSessionId)
    const sessionPaths = sessionPathsOf({ threadId, home: args.sandboxHome })
    const podSize = config.podSize
    const desiredVcpus = podSize?.desiredVcpus ?? config.sandbox.vcpus
    const desiredMemoryGb =
      podSize?.desiredVcpus === undefined ? config.sandbox.memoryGb : podSize.desiredMemoryGb
    const desiredDiskGb = config.sandbox.diskGb
    const analytics = podAnalyticsOf({
      analytics: args.analytics,
      userId: config.userId,
    })
    const lifecycle = podLifecycleCaptureOf({
      analytics,
      sessionId,
    })
    const onWake = wakeBookkeepingOf({
      lifecycle,
      podSizing: args.podSizing,
      sessionId,
      sandboxSessionId,
      provider,
      target,
      desiredVcpus,
      desiredDiskGb,
      log: args.log,
    })
    const steps = new PrepareSteps()
    const wakes = wakeTrackerOf()
    const daemonSession = daemonSessionOf({
      sessionId,
      epoch,
      provider,
      target,
      ...(desiredVcpus === undefined ? {} : { vcpus: desiredVcpus }),
      ...(desiredMemoryGb === undefined ? {} : { memoryGb: desiredMemoryGb }),
      ...(desiredDiskGb === undefined ? {} : { diskGb: desiredDiskGb }),
      onWake,
      onWakeFailed: lifecycle.wakeFailed,
      onWakeStarted: wakes.track,
      onHello: lifecycle.greeted,
      daemonSecret: args.daemonSecret,
      timers: args.timers,
      signal,
      steps,
      probeResize: (probe) =>
        provider.resizeState({
          target,
          shape: { vcpus: probe.open.vcpus, memoryGb: probe.open.memoryGb },
          diskGb: probe.open.diskGb,
        }),
      ...(args.log === undefined ? {} : { log: args.log }),
      ...(args.pingMs === undefined ? {} : { pingMs: args.pingMs }),
    })

    const { calls } = daemonSession
    const routineFolder = sessionRoutineFolderOf({
      run: config.routineRun,
      accessOf: args.routineFolders,
      home: sessionPaths.home,
      threadId,
      calls,
      now: args.timers.now,
      log: args.log,
    })
    const paths = { ...sessionPaths, routineDir: routineFolder?.root }
    const processes = new DaemonProcessPort({
      calls,
      capabilities: () => calls.daemonCapabilities(),
    })
    const files = new DaemonFileSystemPort({ calls })
    const agentFiles = new DaemonAgentFileSystemPort({ calls })
    const publishing = publishingOf({
      config,
      bot: args.bot,
      github: args.github,
      signingKey: args.signingKey,
      envSecrets: args.envSecrets,
      githubFetch: args.githubFetch,
      onRefused: (reason) => shellEnv.revoke({ reason, launchDirectory }),
    })
    const shellEnv = new ShellEnvCell({
      identityOf: publishing.identityOf,
      log: args.log,
    })
    const refreshSecrets = envSecretsRefresher({
      source: publishing.envSecrets,
      cell: shellEnv,
      userId: config.userId,
      projectId: config.projectId,
      sessionId,
      ...(args.log === undefined ? {} : { log: args.log }),
    })
    const refreshGithubToken = githubTokenRefresher({
      reader: publishing.github,
      cell: shellEnv,
      userId: config.userId,
      sessionId,
      launchDirectory,
      log: args.log,
    })
    const refreshSigning = signingRefresher({
      reader: publishing.signingKey,
      cell: shellEnv,
      files,
      calls,
      userId: config.userId,
      launchDirectory,
      log: args.log,
    })
    const currentInstanceId = instanceIdReaderOf({
      provider,
      target,
      sessionId,
      log: args.log,
    })
    let mountedFiles: readonly ProjectFileOutcome[] = []
    const onFilesMounted = (outcomes: readonly ProjectFileOutcome[]): void => {
      mountedFiles = outcomes
    }
    const readCloudVersions = args.cloudVersions
    const trace = sessionTraceOf({ traceFor: args.traceFor, userId: config.userId, sessionId })
    const cloudVersions = cloudVersionsReaderOf({
      read: readCloudVersions === undefined ? undefined : () => readCloudVersions({ threadId }),
      log: args.log,
    })
    const syncCloud =
      cloudVersions === undefined
        ? undefined
        : cloudSyncOf({
            versions: cloudVersions,
            mountFiles: cloudFilesMounterOf({
              source: args.projectFiles,
              userId: config.userId,
              projectId: config.projectId,
              launchDirectory,
              files,
              processes,
              calls,
              log: args.log,
            }),
            rewriteSigning: signingRewriterOf({
              reader: publishing.signingKey,
              cell: shellEnv,
              files,
              calls,
              userId: config.userId,
              launchDirectory,
            }),
            onFilesMounted,
            log: args.log,
            trace,
          })
    const mountCheckout = cloudCheckoutMounterOf({
      source: args.projectFiles,
      userId: config.userId,
      projectId: config.projectId,
      launchDirectory,
      files,
      processes,
      calls,
      log: args.log,
    })
    const prepareController = prepareControllerOf({
      sessionId,
      userId: config.userId,
      launchDirectory,
      sandboxName,
      workspace: config.workspace,
      paths,
      calls,
      daemon: { origin: daemonSession.podOrigin, checked: daemonSession.daemonChecked },
      processes,
      files,
      steps,
      shellEnv,
      refreshSecrets,
      pullRoutineFolder: routineFolder?.pull,
      onFilesMounted,
      projectFiles: args.projectFiles,
      cloudVersions,
      projectId: config.projectId,
      github: publishing.github,
      signingKey: publishing.signingKey,
      preparedOn,
      instanceId: currentInstanceId,
      timers: args.timers,
      setupDeadlineMs: args.setupDeadlineMs,
      log: args.log,
    })
    const gate = prepareController.gate
    const gatedFiles = gatedFilesOf({ files, gate: prepareController.workspaceGate })
    const gitWatch = watchWorkspaceRepos({
      calls,
      gate,
      launchDirectory,
      additionalRepos: config.workspace.additionalRepos,
      ...(args.log === undefined ? {} : { log: args.log }),
    })
    const repoMap = workspaceRepoMap({
      launchDirectory,
      workspace: config.workspace,
    })
    const repoAt = (path: string) => repoMap.find((entry) => entry.path === path)
    const additionalRepos = additionalReposOf({ launchDirectory, workspace: config.workspace })
    const sessionShellEnv = (): Promise<Record<string, string>> =>
      outsideCallScope(async () => {
        await Promise.all([refreshSecrets(), refreshSigning().then(() => refreshGithubToken())])
        return shellEnvironmentOf({ paths, base: shellEnv.current() })
      })
    const hooks = sessionHooksOf({
      access: args.access,
      userId: config.userId,
      projectId: config.projectId,
      mounted: () => mountedFiles,
      bot: publishing.bot !== undefined,
      refusal: () => shellEnv.refusal(),
      log: args.log,
    })
    const daemonToolList = daemonToolsOf({
      processes,
      files,
      agentFiles,
      pathEnv: pathEnvironmentOf(paths),
      gate: prepareController.workspaceGate,
      launcher: new DaemonShellLauncher({ calls }),
      shellEnv: sessionShellEnv,
    })
    const configTools = configToolsOf({
      store: args.configWrites,
      projectId: config.projectId,
      userId: config.userId,
      files: agentFiles,
      photos: args.projectPhotos,
    })
    const browserTools =
      args.browser === undefined
        ? []
        : [
            new BrowserTool({
              actor: placedBrowserOf({
                mac: args.browser.of({ sessionId, userId: config.userId }),
                sandbox: sandboxBrowserOf({ calls, sessionId }),
              }),
              files: agentFiles,
            }),
          ]
    let models: SessionModels
    const advisorModel = (): AdvisorModel => {
      const choice = models.choiceFor({ role: EModelRole.Advisor })
      return {
        port: models.modelOf(choice),
        ref: choice.ref,
        ...(choice.unavailable === undefined ? {} : { unavailable: choice.unavailable }),
      }
    }
    const tools = [
      ...daemonToolList,
      new TaskWriteTool(),
      new RotateContextTool(),
      ...configTools,
      ...browserTools,
      new AdvisorTool({ models: { main: () => models.main, advisor: advisorModel } }),
    ]
    const registry = new InMemoryToolRegistry(tools)
    const byName = new Map(tools.map((tool) => [tool.name, tool]))

    const onFastRefused =
      args.sessions === undefined
        ? undefined
        : fastRefusalHandler({
            sessions: args.sessions,
            sessionId,
            choice: () => models.modelChoice(),
            log: args.log,
          })

    try {
      models = sessionModelsOf({
        override: args.modelFor,
        sessionId,
        userId: config.userId,
        initial: config.models,
        read: () => args.config.models({ sessionId }),
        tokens: args.tokens,
        media: args.media,
        log: args.log,
        ...(trace === undefined ? {} : { trace }),
        onFastRefused,
      })
    } catch (error) {
      calls.close()
      throw error
    }

    const classifierStatus = classifierStatusOf(config.classifier)
    const classifier = new TracedClassifier({
      inner: classifierOf(config.classifier),
      trace,
      status: classifierStatus,
    })

    const keepAlive = startKeepAlive({
      sandbox: provider,
      target,
      timers: args.timers,
      signal,
      log: args.log,
    })

    const promptSpawner = await spawner
    const pictures =
      args.mediaStore === undefined
        ? undefined
        : pictureStoreOf({
            store: args.mediaStore,
            registry: new DbPictureRegistry(),
            userId: config.userId,
            readImage: imageSourceReaderOf({ limitBytes: MAX_INLINE_BYTES }),
          })
    const promptArgs = {
      identity: () => models.main.identity,
      extraFragments: [...(args.plugins?.pod.prompts ?? []), ...publishing.prompts],
      spawner: promptSpawner,
    }
    return {
      remoteCalls: calls,
      workspaceGate: prepareController.workspaceGate,
      filesReadyGate: prepareController.filesReadyGate,
      sandboxWake: sandboxWakeWatchOf({
        provider,
        target,
        wakes,
      }),
      ...(trace === undefined ? {} : { trace }),
      ...(args.terminalStreams === undefined
        ? {}
        : { terminalStreams: () => args.terminalStreams?.(sessionId) ?? 0 }),
      ...(args.panelHolds === undefined
        ? {}
        : { panelHolds: () => args.panelHolds?.(sessionId) ?? 0 }),
      model: models.main,
      classifier,
      classifierStatus,
      rotation: config.rotation,
      ...(analytics === undefined ? {} : { analytics }),
      get modelChoice() {
        return models.modelChoice()
      },
      modelOf: models.modelOf,
      choiceFor: models.choiceFor,
      modelLabelOf,
      tools: registry,
      daemonTools: new Set(daemonToolList.map((tool) => tool.name)),
      effectOf: (name) => byName.get(name)?.effect,
      assembly: defaultPipeline({
        prompt: agentHostPrompt({
          ...promptArgs,
          extraFragments: [
            ...promptArgs.extraFragments,
            ...(routineFolder?.prompts ?? []),
            ...routineKpiPromptsOf(config.routineRun),
          ],
        }),
        launchDirectory,
        additionalRepos,
      }),
      childAssembly: defaultPipeline({
        prompt: agentHostPrompt({ ...promptArgs, groups: SUB_AGENT_PROMPT_GROUPS }),
        launchDirectory,
        additionalRepos,
      }),
      childDeny: [PLAN_TOOL_NAME, ADVISOR_TOOL_NAME],
      uploads: new SandboxSaidUploads({
        userId: config.userId,
        home: args.sandboxHome ?? SANDBOX_HOME_PATH,
        files,
        blobs: args.media === undefined ? null : signerUploadBlobs(args.media),
      }),
      ...attachmentUrlBinding({ signer: args.media, userId: config.userId }),
      ...(args.mediaStore === undefined || pictures === undefined
        ? {}
        : {
            pictures,
            captures: capturedAttachmentsOf({
              userId: config.userId,
              pathsOf: (threadId) => ({
                baseDirectory: launchDirectory,
                variables: pathEnvironmentOf({
                  ...sessionPathsOf({ threadId, home: paths.home }),
                  routineDir: paths.routineDir,
                }),
              }),
              files: gatedFiles,
              mediaStore: args.mediaStore,
              pictures,
            }),
          }),
      uploadMessageFiles: messageFileUploadsOf({
        userId: config.userId,
        files: gatedFiles,
        store: args.mediaStore ?? null,
      }),
      normalizeFailure: normalizeProviderFailure,
      launchDirectory,
      additionalRepoDirectories: additionalRepos.map((entry) => entry.path),
      watchedRepos: () => gitWatch.watchedRepos(),
      onRepo: (listener) => gitWatch.onRepo(listener),
      watchedCheckouts: () => gitWatch.watchedCheckouts(),
      onCheckout: (listener) => gitWatch.onCheckout(listener),
      baseBranchOf: (repoPath) =>
        repoAt(repoPath)?.base ?? prepareController.checkedOutBaseOf(repoPath),
      plugins: args.plugins,
      hooks: mergeHooks([
        hooks ?? {},
        routineFolder?.hooks({ gate: prepareController.workspaceGate }) ?? {},
        routineBacklogHooksOf({
          run: config.routineRun,
          userId: config.userId,
          projectId: config.projectId,
          mainThreadId: threadId,
          backlog: args.routineBacklog,
          log: args.log,
        }),
      ]),
      runningShells: () => countRunningShells({ calls }),
      env: sessionShellEnv,
      ...(publishing.bot === undefined ? {} : { bot: publishing.bot }),
      placeContextFiles: contextFilesPlacerOf({
        directory: paths.contextDir,
        marker: join(paths.sessionDir, CONTEXT_FILES_PLACED_MARKER),
        port: files,
      }),
      prepare: prepareController.prepare,
      ...(syncCloud === undefined ? {} : { syncCloud }),
      ...(mountCheckout === undefined ? {} : { mountCheckout }),
      subscribePrepareOutput: (listener) => steps.subscribeOutput(listener),
      // the setup script may start, or finish, before a replacement host subscribes: replay it
      subscribeSetup: prepareController.subscribeSetup,
      stop: async () => {
        keepAlive.stop()
        calls.close('detached')
      },
      release: async () => {
        keepAlive.release()
        calls.close('detached')
      },
    }
  }
}
