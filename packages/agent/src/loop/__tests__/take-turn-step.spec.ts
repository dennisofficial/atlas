import { describe, expect, it } from 'bun:test'

import {
  EAssistantPlaceholder,
  ECredentialAvailability,
  ECredentialFence,
  EModelWaitCause,
  toAccountId,
} from '@dltech/atlas-core'

import { rigOf, THREAD } from '../../__tests__/exit-fixture'
import { ModelAdmissionBlockedError } from '../../model/admission-blocked'
import type { TurnSpend } from '../../ledger/turn-ledger.port'
import { PauseSignal } from '../pause-signal'
import { ETurnStatus } from '../turn-outcome'

const nudgesOf = (rig: ReturnType<typeof rigOf>) =>
  rig.record.eventsOf(THREAD).filter((event) => event.type === 'nudge')

const blockedError = (): ModelAdmissionBlockedError => {
  const key = { accountId: toAccountId('account-a'), providerId: 'anthropic', modelId: 'opus' }
  return new ModelAdmissionBlockedError({
    block: {
      key,
      snapshot: {
        key,
        availability: ECredentialAvailability.QuotaExhausted,
        revision: { fence: ECredentialFence.Replaced, value: 1 },
        since: '2026-12-15T00:00:00.000Z',
      },
    },
  })
}

describe('a turn whose step comes back empty', () => {
  it('re-asks the same request and bills both steps without a nudge', async () => {
    const recorded: TurnSpend[] = []
    const rig = rigOf({
      script: [
        { usage: { inputTokens: 10, outputTokens: 1 } },
        { text: 'the answer', usage: { inputTokens: 20, outputTokens: 5 } },
      ],
      overrides: {
        spend: {
          ledger: {
            record: async (spend) => {
              recorded.push(spend)
            },
            forThread: async () => recorded,
            forThreadTree: async () => ({ own: recorded, delegated: [] }),
          },
        },
      },
    })

    const outcome = await rig.runner.say({ threadId: THREAD, text: 'go again' })

    expect(outcome).toMatchObject({ status: ETurnStatus.Completed })
    expect(rig.model.requests).toHaveLength(2)
    expect(rig.model.requests[1]?.assembled).toEqual(rig.model.requests[0]?.assembled)
    expect(nudgesOf(rig)).toHaveLength(0)
    expect(recorded).toHaveLength(1)
    expect(recorded[0]).toMatchObject({
      status: ETurnStatus.Completed,
      steps: 2,
      inputTokens: 30,
      outputTokens: 6,
    })
  })

  it('raw-retries once and gives the nudged step no second retry', async () => {
    const rig = rigOf({ script: [{}, {}, {}] })

    const outcome = await rig.runner.say({ threadId: THREAD, text: 'go again' })

    expect(outcome).toMatchObject({ status: ETurnStatus.Completed })
    expect(rig.model.requests).toHaveLength(3)
    expect(nudgesOf(rig)).toHaveLength(1)
    const last = rig.record.eventsOf(THREAD).at(-1)
    expect(last).toMatchObject({
      type: 'assistant-said',
      placeholder: EAssistantPlaceholder.NoContent,
    })
  })

  it('ends waiting for the model when the raw retry is blocked', async () => {
    const rig = rigOf({ script: [{}, { throws: blockedError() }] })

    const outcome = await rig.runner.say({ threadId: THREAD, text: 'go again' })

    expect(outcome).toMatchObject({
      status: ETurnStatus.WaitingForModel,
      waiting: { cause: EModelWaitCause.Availability },
    })
    expect(rig.model.requests).toHaveLength(2)
  })

  it('records a partial reply as an interrupted hand-off and pauses', async () => {
    const pause = new PauseSignal()
    const rig = rigOf({
      script: [{}, { text: 'half an answer', streamMs: 14 }],
      overrides: {
        onChunk: (chunk) => {
          if (chunk.type === 'text-delta') pause.abortModelStep()
          return chunk
        },
      },
    })

    const outcome = await rig.runner.say({ threadId: THREAD, text: 'go again', pause })

    expect(outcome.status).toBe(ETurnStatus.HandoffPaused)
    expect(pause.stepSettling).toBe(false)
    const aborted = rig.record
      .eventsOf(THREAD)
      .filter((event) => event.type === 'assistant-said' && event.aborted === 'handoff')
    expect(aborted).toHaveLength(1)
    expect(aborted[0]).toMatchObject({ interrupted: true, parts: [{ type: 'text', text: 'h' }] })
  })
})
