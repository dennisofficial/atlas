import { sessionStreamTransport, type ApiClient } from '@dltech/atlas-api-router'
import { EStreamSurface } from '@dltech/atlas-protocol'
import {
  createStreamConnection,
  systemStreamScheduler,
  type StreamConnection,
} from '@dltech/atlas-client/stream'

import { eventSchema, eventTypes, views } from './registered-plugins'

export { clearSessionLog, sessionLog } from './session-cache'

let held: { client: ApiClient; connection: StreamConnection } | undefined

export const sessionStream = (client: ApiClient): StreamConnection => {
  if (held?.client === client) {
    held.connection.connect()
    return held.connection
  }
  held?.connection.close()
  const connection = createStreamConnection({
    transport: sessionStreamTransport({ client, surface: EStreamSurface.Ios }),
    scheduler: systemStreamScheduler,
    networkSignal: () => () => {},
    eventSchema: eventSchema,
    knownEventTypes: eventTypes,
    views,
  })
  held = { client, connection }
  connection.connect()
  return connection
}
