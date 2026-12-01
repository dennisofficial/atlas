import { RemoteCalls, systemTimers } from '@dltech/atlas-host'

import { abortable } from '../../abortable'

const calls = new RemoteCalls({
  sessionId: 'aborted-ready',
  token: 'test-token',
  connector: async () => async () => new Promise(() => undefined),
  timers: systemTimers,
  onFenced: () => undefined,
})
calls.open({ epoch: 1 })
const reason = new Error('the holder drained')
await abortable(calls.ready(), AbortSignal.abort(reason)).catch(() => undefined)
calls.close()
await new Promise((resolve) => setTimeout(resolve, 10))
console.log('survived the rejected source of an aborted wait')
