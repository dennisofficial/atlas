import {
  ECloudSyncKey,
  EWorkspaceStep,
  EWorkspaceStepState,
  reusesPreparedWorkspace,
  sandboxWakeFailureOf,
  type EPodOrigin,
  type FileSystemPort,
  type PreparedOn,
  type ProcessPort,
} from '@dltech/atlas-core'
import {
  FilesReadyGate,
  RemoteCalls,
  ReadyTimeoutError,
  WorkspaceGate,
  type BootNotice,
  type HostTimers,
  type PrepareResult,
  type PrepareStepReporter,
  type SetupLifecycle,
} from '@dltech/atlas-host'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'
import { daemonDeadlineFailureOf } from '@dltech/atlas-pods/sandbox/wake-deadline'

import type { WorkspaceConfig } from '../config/agent-host-config'
import type { ProjectFilesSource } from '../config/project-files'
import type { GithubTokenReader } from '../tokens/github-token-reader'
import type { SigningKeyReader } from '../tokens/signing-key-reader'
import { abortable } from './abortable'
import type { CloudVersionsReader } from './cloud-sync'
import type { PrepareSteps } from './prepare-steps'
import { EPrepareWork, PrepareTimings } from './prepare-timings'
import type { ProjectFileOutcome, ScopedFileMount } from './project-files'
import { shellEnvironmentOf, type SessionPaths } from './session-paths'
import type { ShellEnvCell } from './shell-env'
import { prepareSigning } from './signing-setup'
import { ensureWorkspace } from './workspace-setup'

const SETUP_DEADLINE_MS = 15 * 60_000

export type PrepareController = {
  gate: Promise<void>
  workspaceGate: WorkspaceGate
  filesReadyGate: FilesReadyGate
  prepare(onStep?: PrepareStepReporter): Promise<PrepareResult>
  subscribeSetup(listener: (lifecycle: SetupLifecycle) => void): void
  checkedOutBaseOf(repoPath: string): string | null
}

export const prepareControllerOf = (args: {
  sessionId: string
  userId: string
  launchDirectory: string
  sandboxName: string
  workspace: WorkspaceConfig
  paths: SessionPaths
  calls: Pick<RemoteCalls, 'ready' | 'ackScope'>
  daemon: { origin(): EPodOrigin; checked(): Promise<void> }
  processes: ProcessPort
  files: FileSystemPort
  steps: PrepareSteps
  shellEnv: ShellEnvCell
  refreshSecrets: (signal: AbortSignal) => Promise<void>
  pullRoutineFolder?: (() => Promise<readonly BootNotice[]>) | undefined
  onFilesMounted?: ((outcomes: readonly ProjectFileOutcome[]) => void) | undefined
  projectFiles: ProjectFilesSource | undefined
  cloudVersions?: CloudVersionsReader | undefined
  projectId: string | null
  github: Pick<GithubTokenReader, 'read'>
  signingKey: Pick<SigningKeyReader, 'read'> | undefined
  preparedOn: Promise<PreparedOn | undefined> | undefined
  instanceId: () => Promise<string | undefined>
  timers: HostTimers
  setupDeadlineMs: number | undefined
  log: LogPort | undefined
}): PrepareController => {
  const { sessionId, userId, launchDirectory, calls, processes, files, steps, shellEnv } = args
  let mountsUnread = false
  const projectFileMounts = async (signal: AbortSignal): Promise<readonly ScopedFileMount[]> => {
    const source = args.projectFiles
    if (source === undefined) return []
    try {
      return await abortable(source.read({ userId, projectId: args.projectId }), signal)
    } catch (error) {
      mountsUnread = true
      args.log?.error({
        source: 'runtime.project-files',
        message: `reading Cloud file mounts for ${sessionId} failed; the sandbox starts without them`,
        ...logFieldsOf({ error }),
      })
      return []
    }
  }
  let setupListener: ((lifecycle: SetupLifecycle) => void) | undefined
  const setupLifecycles: SetupLifecycle[] = []
  const checkedOutBranches = new Map<string, string>()
  const reuseOf = async (
    signal: AbortSignal,
  ): Promise<{ reused: boolean; instanceId?: string }> => {
    const [preparedOn, instanceId] = await abortable(
      Promise.all([args.preparedOn ?? Promise.resolve(undefined), args.instanceId()]),
      signal,
    )
    return {
      reused: reusesPreparedWorkspace({ preparedOn, instanceId, origin: args.daemon.origin() }),
      ...(instanceId === undefined ? {} : { instanceId }),
    }
  }
  const linkUp = async (link: { signal: AbortSignal }): Promise<void> => {
    try {
      await abortable(calls.ready(), link.signal)
    } catch (error) {
      if (error instanceof ReadyTimeoutError) throw daemonDeadlineFailureOf({})
      throw error
    }
  }
  const linkReady = async (link: {
    signal: AbortSignal
    timings: PrepareTimings
    onLinkUp: () => void
  }): Promise<void> => {
    await link.timings.time(EPrepareWork.LinkReady, async () => {
      await linkUp(link)
      link.onLinkUp()
    })
    await link.timings.time(EPrepareWork.Verify, async () => {
      await abortable(args.daemon.checked(), link.signal)
      await linkUp(link)
    })
  }
  const attempt = (signal: AbortSignal, onLinkUp: () => void): Promise<PrepareResult> => {
    const timings = new PrepareTimings()
    return timings
      .time(EPrepareWork.Link, () => linkReady({ signal, timings, onLinkUp }))
      .then(async (): Promise<PrepareResult> => {
        if (!signal.aborted) workspaceGate.markPodUp()
        const { pullRoutineFolder } = args
        const folder =
          pullRoutineFolder === undefined
            ? Promise.resolve([])
            : timings.time(EPrepareWork.RoutineFolder, () => abortable(pullRoutineFolder(), signal))
        folder.catch(() => undefined)
        const { reused, instanceId } = await timings.time(EPrepareWork.Reuse, () => reuseOf(signal))
        if (reused) {
          const notices = await folder
          return {
            ok: true,
            reused: true,
            instanceId,
            ...(notices.length === 0 ? {} : { notices }),
            timings: timings.values(),
          }
        }
        steps.report({
          step: EWorkspaceStep.Daemon,
          state: EWorkspaceStepState.Done,
        })
        mountsUnread = false
        let mounted: readonly ProjectFileOutcome[] = []
        const { token, mounts, versions } = await timings.time(EPrepareWork.Access, async () => {
          const refusals = shellEnv.refusalCount()
          const [versions, token] = await Promise.all([
            abortable(args.cloudVersions?.() ?? Promise.resolve(undefined), signal),
            abortable(args.github.read({ userId }), signal),
          ])
          const [signing, mounts] = await Promise.all([
            prepareSigning({
              reader: args.signingKey,
              files,
              calls,
              userId,
              launchDirectory,
              signal,
              log: args.log,
            }),
            projectFileMounts(signal),
          ])
          if (refusals === shellEnv.refusalCount()) {
            await shellEnv.refresh({ token, signing, launchDirectory, signal })
          }
          await args.refreshSecrets(signal)
          return { token, mounts, versions }
        })
        const prepared = await ensureWorkspace({
          timings,
          mounts,
          env: shellEnvironmentOf({ paths: args.paths, base: shellEnv.current() }),
          calls,
          processes,
          files,
          workspace: args.workspace,
          githubToken: token,
          launchDirectory,
          sandboxName: args.sandboxName,
          signal,
          onStep: (step) => steps.report(step),
          onOutput: (text) => steps.output(text),
          onSetup: (lifecycle) => {
            setupLifecycles.push(lifecycle)
            setupListener?.(lifecycle)
          },
          onCheckedOut: ({ path, branch }) => checkedOutBranches.set(path, branch),
          onMounted: (outcomes) => {
            mounted = outcomes
            filesReadyGate.markFilesReady()
            args.onFilesMounted?.(outcomes)
          },
          ...(args.log === undefined ? {} : { log: args.log }),
        })
        if (!prepared.ok) return prepared
        const notices = [...(prepared.notices ?? []), ...(await folder)]
        const cloud =
          versions === undefined
            ? undefined
            : {
                ...(mountsUnread
                  ? {}
                  : { [ECloudSyncKey.Files]: { version: versions.files, detail: mounted } }),
                [ECloudSyncKey.Signing]: { version: versions.signing },
              }
        return {
          ...prepared,
          ...(notices.length === 0 ? {} : { notices }),
          instanceId,
          timings: timings.values(),
          ...(cloud === undefined ? {} : { cloud }),
        }
      })
      .catch((error: unknown): PrepareResult => {
        steps.failOpen(error instanceof Error ? error.message : String(error))
        args.log?.error({
          source: 'runtime.workspace-setup',
          message: `workspace setup for ${sessionId} failed`,
          ...logFieldsOf({ error }),
        })
        const wakeFailure = sandboxWakeFailureOf(error)
        return {
          ok: false,
          reason: error instanceof Error ? error.message : String(error),
          ...(wakeFailure === undefined ? {} : { wakeFailure }),
        }
      })
  }
  const deadlineMs = args.setupDeadlineMs ?? SETUP_DEADLINE_MS
  let failedAttempt: Promise<PrepareResult> | undefined
  const workspaceGate = new WorkspaceGate()
  const filesReadyGate = new FilesReadyGate()
  const start = (previous: Promise<unknown>): Promise<PrepareResult> => {
    const controller = new AbortController()
    let deadline: unknown
    let expired: (result: PrepareResult) => void = () => undefined
    const armed = new Promise<PrepareResult>((resolve) => {
      expired = resolve
    })
    const armSetupBudget = (): void => {
      deadline = args.timers.setTimeout(() => {
        args.log?.error({
          source: 'runtime.workspace-setup',
          message: `workspace setup for ${sessionId} did not finish within ${deadlineMs}ms`,
        })
        controller.abort(new Error(`workspace setup did not finish within ${deadlineMs}ms`))
        steps.failOpen(`workspace setup did not finish within ${deadlineMs}ms`)
        expired({
          ok: false,
          reason: `workspace setup did not finish within ${deadlineMs}ms`,
        })
      }, deadlineMs)
    }
    const running = previous.then(() => attempt(controller.signal, armSetupBudget))
    const outcome = Promise.race([running, armed]).then((result) => {
      args.timers.clearTimeout(deadline)
      if (!result.ok) failedAttempt = running
      return result
    })
    workspaceGate.arm(outcome)
    filesReadyGate.arm(outcome)
    return outcome
  }
  let current = start(Promise.resolve())
  return {
    gate: current.then(() => undefined),
    workspaceGate,
    filesReadyGate,
    prepare: (onStep?: PrepareStepReporter): Promise<PrepareResult> => {
      if (onStep !== undefined) steps.subscribe(onStep)
      const previous = failedAttempt
      if (previous === undefined) return current
      failedAttempt = undefined
      current = start(previous)
      return current
    },
    subscribeSetup: (listener) => {
      setupListener = listener
      for (const lifecycle of setupLifecycles) listener(lifecycle)
    },
    checkedOutBaseOf: (repoPath) => checkedOutBranches.get(repoPath) ?? null,
  }
}
