import type { ViewCatchUpFailure } from '@dltech/atlas-control'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'

export const viewCatchUpFailureLogOf =
  (log: LogPort) =>
  ({ sessionId, error }: ViewCatchUpFailure): void => {
    log.error({
      source: 'agent.host.view-catch-up',
      data: { sessionId },
      message: 'session view catch-up failed',
      ...logFieldsOf({ error }),
    })
  }
