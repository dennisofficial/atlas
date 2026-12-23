import { expect, test } from 'bun:test'

import { toUIMessageStream } from '../ui-stream'
import { call, chunk, result, turnEnd } from './resume-fixture'

const events = async function* () {
  yield chunk(1, { type: 'tool-call', name: 'bash', callId: 'c1', input: { command: 'true' } })
    .event
  yield call(2).event
  yield result(3).event
  yield turnEnd(4).event
}

test('the non-resume live stream does not emit a completed tool input twice', async () => {
  const stream = toUIMessageStream(events(), { includeToolInputs: true, includeToolResults: true })
  const chunks = await Array.fromAsync(stream)
  expect(chunks.filter((part) => part.type === 'tool-input-available')).toHaveLength(1)
})
