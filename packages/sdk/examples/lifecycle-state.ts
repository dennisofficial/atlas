import { sqliteRuntime } from '@byatlas/agent-sdk'

const runtime = sqliteRuntime('./review.sqlite')

try {
  const state = await runtime.status('review-7')
  console.log(state.status, state.pendingInputs, state.callId)
} finally {
  await runtime.close()
}
