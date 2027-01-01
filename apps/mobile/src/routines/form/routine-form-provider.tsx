import {
  draftOf,
  heldRoutineEditOf,
  NO_ROUTINE_CONFLICTS,
  type RoutineDraft,
  type RoutineField,
  routineFormOf,
  type RoutineHeld,
} from '@dltech/atlas-client/routines'
import { ROUTINE_TIMEZONE_KEY, routineTimezoneOf } from '@dltech/atlas-client/settings'
import type { Routine } from '@dltech/atlas-protocol'
import type { Project } from '@dltech/atlas-wire/web'
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { z } from 'zod'

import { useAuth } from '../../auth/auth-provider'
import { EResourceState, shownResourceStateOf } from '../../settings/api-resource-state'
import { useSettings } from '../../settings/settings-provider'
import { useApiResource } from '../../settings/use-api-resource'
import { useRoutinesVersion } from '../routine-changes'
import { type RoutinesApi, routinesApi } from '../routines-api'

export enum ERoutineFormMode {
  Create = 'create',
  Edit = 'edit',
}

type RoutineFormLoad = { projects: readonly Project[]; routine: Routine | undefined }

type RoutineFormContextValue = {
  mode: ERoutineFormMode
  routineId: string | null
  routine: Routine | undefined
  draft: RoutineDraft | null
  conflicts: ReadonlySet<RoutineField>
  patch: (changes: Partial<RoutineDraft>) => void
  projects: readonly Project[]
  client: RoutinesApi | null
  state: EResourceState
  reload: () => void
}

const RoutineFormContext = createContext<RoutineFormContextValue | null>(null)

export const RoutineFormProvider = ({
  routineId,
  children,
}: {
  routineId: string | null
  children: ReactNode
}) => {
  const { api } = useAuth()
  const settings = useSettings()
  const client = useMemo(() => (api === undefined ? null : routinesApi({ api })), [api])
  const load = useCallback(async (): Promise<RoutineFormLoad> => {
    if (api === undefined || client === null) return { projects: [], routine: undefined }
    const [projects, routine] = await Promise.all([
      api.projects.list.query(),
      routineId === null ? Promise.resolve(undefined) : client.get({ routineId }),
    ])
    return { projects, routine }
  }, [api, client, routineId])
  const version = useRoutinesVersion()
  const resource = useApiResource({ load, deps: [load, version] })
  const [created, setCreated] = useState<RoutineDraft | null>(null)
  const [held, setHeld] = useState<RoutineHeld | null>(null)
  const stored = settings.read({ key: ROUTINE_TIMEZONE_KEY, schema: z.string() })
  const loaded = resource.data
  const routine = loaded?.routine
  const ready = resource.state === EResourceState.Ready && settings.ready
  const creating = routineId === null

  useEffect(() => {
    if (!creating || !ready || loaded === null) return
    setCreated(
      (current) =>
        current ??
        draftOf(undefined, {
          projectId: loaded.projects[0]?.id ?? '',
          defaultTimezone: routineTimezoneOf(stored),
        }),
    )
  }, [creating, ready, loaded, stored])

  const edited = routine === undefined ? null : routineFormOf({ routine, held })
  const draft = creating ? created : (edited?.draft ?? null)

  const patch = useCallback(
    (changes: Partial<RoutineDraft>) => {
      if (creating) {
        setCreated((current) => (current === null ? current : { ...current, ...changes }))
        return
      }
      if (routine === undefined) return
      setHeld((current) => heldRoutineEditOf({ routine, held: current, patch: changes }))
    },
    [creating, routine],
  )

  return (
    <RoutineFormContext.Provider
      value={{
        mode: creating ? ERoutineFormMode.Create : ERoutineFormMode.Edit,
        routineId,
        routine,
        draft,
        conflicts: edited?.conflicts ?? NO_ROUTINE_CONFLICTS,
        patch,
        projects: loaded?.projects ?? [],
        client,
        state: shownResourceStateOf({ state: resource.state, loaded: loaded !== null }),
        reload: resource.reload,
      }}
    >
      {children}
    </RoutineFormContext.Provider>
  )
}

export const useRoutineForm = (): RoutineFormContextValue => {
  const value = useContext(RoutineFormContext)
  if (value === null) throw new Error('useRoutineForm needs a RoutineFormProvider')
  return value
}
