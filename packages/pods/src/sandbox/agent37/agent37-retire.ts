import { isAgent37Missing, type Agent37Client } from './agent37-client'
import { AGENT37_POD_SESSION_KEY } from './agent37-instances'

export const AGENT37_RETIRED_POD_SESSION_KEY = 'atlasRetiredPodSessionId'

export const agent37RetiredNameOf = (podSessionId: string): string =>
  `atlas-retired-${podSessionId}`

export class Agent37StillAttributedError extends Error {
  constructor(instanceId: string) {
    super(
      `agent37 instance ${instanceId} still carries ${AGENT37_POD_SESSION_KEY} after the retire`,
    )
    this.name = 'Agent37StillAttributedError'
  }
}

const editRetired = async (args: {
  client: Agent37Client
  instanceId: string
  podSessionId: string
}): Promise<void> => {
  await args.client.edit({
    id: args.instanceId,
    name: agent37RetiredNameOf(args.podSessionId),
    metadata: null,
  })
  await args.client.edit({
    id: args.instanceId,
    metadata: { [AGENT37_RETIRED_POD_SESSION_KEY]: args.podSessionId },
  })
  const retired = await args.client.get({ id: args.instanceId })
  if (retired.metadata?.[AGENT37_POD_SESSION_KEY] !== undefined) {
    throw new Agent37StillAttributedError(args.instanceId)
  }
}

export const retireAgent37Instance = async (args: {
  client: Agent37Client
  instanceId: string
  podSessionId: string
  log?: ((line: string) => void) | undefined
}): Promise<void> => {
  try {
    await editRetired(args)
    args.log?.(`agent37 retired instance ${args.instanceId} of ${args.podSessionId}`)
  } catch (error) {
    if (!isAgent37Missing(error)) throw error
    args.log?.(`agent37 instance ${args.instanceId} is gone, so it counts as retired`)
  }
}
