import { useCallback, useEffect, useRef, useState } from 'react'

import { sessionCreateInputOf } from '@dltech/atlas-client/session'
import {
  NO_SANDBOX_TYPE_SELECTION,
  type SandboxTypeSelection,
  sandboxTypeSentOf,
  sandboxTypeShownOf,
  toggledSandboxSelectionOf,
} from '@dltech/atlas-client/settings'
import type { Attachment, ESandboxType, SaidUpload } from '@dltech/atlas-core'
import type { SessionModelChoice } from '@dltech/atlas-protocol'

import type { ProjectAnswer, ProjectRequest } from '../ui/project-prompt-model'
import type { ProjectPromptControl } from '../ui/hooks/use-project-prompt'
import { firstMessageOf, resolveProjectOf, type GitRemote } from './new-session'
import { readOriginUrl, remoteDefaultBranch } from './git-remote'
import { projectSandboxTypeOf, type SandboxTypeProject } from './sandbox-type-toggle'
import type { SessionApi } from './session-api'

export type NewSessionControl = {
  prompt: ProjectPromptControl
  creating: boolean
  sandboxType: ESandboxType | undefined
  handleToggleSandboxType: () => void
  handleCreate: (args: {
    text: string
    media: readonly Attachment[]
    uploads: readonly SaidUpload[]
  }) => Promise<void>
}

const GIT_REMOTE: GitRemote = {
  readOriginUrl: (args) => readOriginUrl(args),
  remoteDefaultBranch: (args) => remoteDefaultBranch(args),
}

const messageOf = (failure: unknown): string =>
  failure instanceof Error ? failure.message : String(failure)

export function useNewSession(args: {
  api: SessionApi
  cwd: string
  model: SessionModelChoice | null
  ask: (request: ProjectRequest) => Promise<ProjectAnswer>
  prompt: ProjectPromptControl
  git?: GitRemote | undefined
  onCreated: (created: { sessionId: string; model: SessionModelChoice | null }) => void
  onProblem: (reason: string) => void
}): NewSessionControl {
  const creating = useRef(false)
  const [busy, setBusy] = useState(false)
  const [selection, setSelection] = useState<SandboxTypeSelection>(NO_SANDBOX_TYPE_SELECTION)
  const [project, setProject] = useState<SandboxTypeProject | null>(null)
  const chosen = useRef(selection)
  chosen.current = selection
  const known = useRef({ selection, project })
  known.current = { selection, project }

  const { api, cwd } = args
  const git = args.git ?? GIT_REMOTE
  const asked = useRef(false)

  useEffect(() => {
    if (asked.current) return
    asked.current = true
    let live = true
    void projectSandboxTypeOf({ api, cwd, git, isMounted: () => live })
      .then((resolved) => {
        if (live && resolved !== null) setProject(resolved)
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [api, cwd, git])

  const latest = useRef(args)
  latest.current = args

  const handleToggleSandboxType = useCallback((): void => {
    const { selection, project } = known.current
    const projectId = project?.id ?? null
    setSelection(
      toggledSandboxSelectionOf({
        shown: sandboxTypeShownOf({ selection, projectId, resolvedDefault: project?.type }),
        projectId,
      }),
    )
  }, [])

  const handleCreate = useCallback(
    async (message: {
      text: string
      media: readonly Attachment[]
      uploads: readonly SaidUpload[]
    }): Promise<void> => {
      if (creating.current) return
      creating.current = true
      setBusy(true)

      const { api, cwd, model, ask, prompt, onCreated, onProblem } = latest.current
      const git = latest.current.git ?? GIT_REMOTE

      try {
        const resolved = await resolveProjectOf({
          cwd,
          projects: api,
          git,
          ask,
          isMounted: prompt.isMounted,
        })
        if (resolved === 'cancelled') return

        const created = await api.createSession(
          sessionCreateInputOf({
            projectId: resolved.projectId,
            ...(model === null
              ? {}
              : { model: model.ref, effort: model.effort, fast: model.fast ? true : undefined }),
            sandboxType: sandboxTypeSentOf({
              selection: chosen.current,
              projectId: resolved.projectId,
            }),
            firstMessage: firstMessageOf(message),
          }),
        )
        onCreated({ sessionId: created.sessionId, model })
      } catch (failure) {
        onProblem(messageOf(failure))
      } finally {
        creating.current = false
        setBusy(false)
      }
    },
    [],
  )

  return {
    prompt: args.prompt,
    creating: busy,
    sandboxType: sandboxTypeShownOf({
      selection,
      projectId: project?.id ?? null,
      resolvedDefault: project?.type,
    }),
    handleToggleSandboxType,
    handleCreate,
  }
}
