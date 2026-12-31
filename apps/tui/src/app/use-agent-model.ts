import { useCallback, useEffect, useMemo, useState } from 'react'

import { EEffort, refKey } from '@dltech/atlas-core'
import type { CrewRow } from '@dltech/atlas-plugin-crew/client'
import { agentModelSet } from '@dltech/atlas-plugin-crew/core'
import type { SessionModelChoice } from '@dltech/atlas-protocol'

import { messageOf } from '../message-of'
import type { SwitcherChoice } from '../ui/switcher-model'
import type { SessionApi } from './session-api'

export type AgentModelReading = { ref: string; effort: EEffort | null; fast: boolean }

export type AgentModelTarget = {
  agentId: string
  model: SessionModelChoice | null
  pick: (choice: SwitcherChoice) => void
}

type Picks = ReadonlyMap<string, AgentModelReading>

const NO_PICKS: Picks = new Map()

const recordedOf = (args: {
  crew: readonly CrewRow[]
  agentId: string
}): AgentModelReading | null => {
  const model = args.crew.find((row) => row.agentId === args.agentId)?.model
  if (model === undefined) return null

  return { ref: model.ref, effort: model.effort ?? null, fast: model.fast ?? false }
}

const sameReading = (left: AgentModelReading, right: AgentModelReading | null): boolean =>
  right !== null &&
  left.ref === right.ref &&
  left.effort === right.effort &&
  left.fast === right.fast

const withoutPick = (args: { picks: Picks; agentId: string; pick: AgentModelReading }): Picks => {
  if (args.picks.get(args.agentId) !== args.pick) return args.picks

  const next = new Map(args.picks)
  next.delete(args.agentId)
  return next
}

const unrecordedOf = (args: { picks: Picks; crew: readonly CrewRow[] }): Picks =>
  [...args.picks].reduce(
    (picks, [agentId, pick]) =>
      sameReading(pick, recordedOf({ crew: args.crew, agentId }))
        ? withoutPick({ picks, agentId, pick })
        : picks,
    args.picks,
  )

export function useAgentModel(args: {
  api: Pick<SessionApi, 'runCommand'>
  sessionId: string
  viewing: string | null
  crew: readonly CrewRow[]
  onProblem: (reason: string) => void
}): { shown: AgentModelReading | null; target: AgentModelTarget | null } {
  const { api, sessionId, viewing, crew, onProblem } = args
  const [picks, setPicks] = useState<Picks>(NO_PICKS)

  useEffect(() => {
    setPicks((held) => unrecordedOf({ picks: held, crew }))
  }, [crew, picks])

  const handlePick = useCallback(
    (picked: { agentId: string; choice: SwitcherChoice }) => {
      const { agentId, choice } = picked
      if (choice.ref === null) return

      const pick = { ref: refKey(choice.ref), effort: choice.effort, fast: choice.fast }
      setPicks((held) => new Map(held).set(agentId, pick))

      void api
        .runCommand({
          sessionId,
          name: agentModelSet.spec.name,
          args: {
            agentId,
            model: pick.ref,
            effort: pick.effort,
            ...(pick.fast ? { fast: true } : {}),
          },
        })
        .catch((failure: unknown) => {
          setPicks((held) => withoutPick({ picks: held, agentId, pick }))
          onProblem(`could not switch the model — ${messageOf(failure)}`)
        })
    },
    [api, sessionId, onProblem],
  )

  const shown =
    viewing === null ? null : (picks.get(viewing) ?? recordedOf({ crew, agentId: viewing }))
  const ref = shown?.ref
  const effort = shown?.effort ?? EEffort.Medium
  const fast = shown?.fast ?? false

  const target = useMemo<AgentModelTarget | null>(
    () =>
      viewing === null
        ? null
        : {
            agentId: viewing,
            model: ref === undefined ? null : { ref, effort, fast },
            pick: (choice) => handlePick({ agentId: viewing, choice }),
          },
    [viewing, ref, effort, fast, handlePick],
  )

  return { shown, target }
}
