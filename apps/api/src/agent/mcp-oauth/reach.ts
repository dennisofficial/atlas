import { EDefinitionOrigin } from '@dltech/atlas-core'

export type HeldSessionServer = {
  sessionId: string
  serverId: string
  layer: EDefinitionOrigin
}

const LAYER_PRECEDENCE: readonly EDefinitionOrigin[] = [
  EDefinitionOrigin.User,
  EDefinitionOrigin.Group,
  EDefinitionOrigin.Project,
]

const precedenceOf = (layer: EDefinitionOrigin): number => LAYER_PRECEDENCE.indexOf(layer)

export const sessionsReachedBy = (args: {
  serverId: string
  candidates: readonly HeldSessionServer[]
}): string[] => {
  const winners = new Map<string, HeldSessionServer>()
  for (const candidate of args.candidates) {
    const held = winners.get(candidate.sessionId)
    if (held === undefined || precedenceOf(candidate.layer) > precedenceOf(held.layer)) {
      winners.set(candidate.sessionId, candidate)
    }
  }
  return [...winners.values()]
    .filter((winner) => winner.serverId === args.serverId)
    .map((winner) => winner.sessionId)
}

export const sessionsToNotifyOf = (args: {
  started: string | undefined
  reached: readonly string[]
}): string[] => [
  ...new Set([...(args.started === undefined ? [] : [args.started]), ...args.reached]),
]
