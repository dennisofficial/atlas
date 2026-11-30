import { EModelWaitCause, EWaitEpisodeKind } from '../../../model-recovery/waiting'
import { toCallId, toThreadId } from '../../../events/ids'

export const CHILD = toThreadId('thread-child')

export const CALL = toCallId('call-1')

export const SAMPLE_ARGS = {
  provider: { id: 'fixture', modelId: 'fixture-model' },
  waiting: {
    episode: {
      kind: EWaitEpisodeKind.ControlPlane,
      code: 'outage',
      providerId: 'fixture',
      modelId: null,
    } as const,
    cause: EModelWaitCause.ControlPlane,
    providerId: 'fixture',
    accountId: null,
    modelId: null,
    reason: null,
    resetAt: null,
    affectedThreadIds: [],
  },
}
