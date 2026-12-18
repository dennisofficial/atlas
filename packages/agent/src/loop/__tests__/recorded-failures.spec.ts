import { describe, expect, it } from 'bun:test'

import {
  EProviderFailureKind,
  EProviderFailureScope,
  EProviderRetry,
  toRunId,
  toThreadId,
} from '@dltech/atlas-core'

import type { NormalizeFailure } from '../../model/run-failure'
import { InMemoryAgentRecord, SequentialIds } from '../../testing'
import { recordEscapedFailure } from '../recorded-failures'

const THREAD = toThreadId('thread-1')

const unexplained: NormalizeFailure = ({ message }) => ({
  kind: EProviderFailureKind.Other,
  scope: EProviderFailureScope.Request,
  retry: EProviderRetry.Never,
  message,
})

describe('recordEscapedFailure', () => {
  it.each([
    { thrown: new Error('loop broke'), message: 'loop broke' },
    { thrown: { message: 'shaped like an error' }, message: '[object Object]' },
  ])('records $message as the failure message', async ({ thrown, message }) => {
    const record = new InMemoryAgentRecord(new SequentialIds())

    const failure = await recordEscapedFailure({
      record,
      threadId: THREAD,
      runId: toRunId('run-1'),
      error: thrown,
      identity: { id: 'anthropic', modelId: 'opus' },
      normalizeFailure: unexplained,
    })

    expect(failure.message).toBe(message)
    expect(record.eventsOf(THREAD)).toMatchObject([{ type: 'run-failed', failure: { message } }])
  })
})
