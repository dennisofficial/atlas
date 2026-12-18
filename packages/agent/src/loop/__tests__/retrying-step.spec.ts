import { describe, expect, it } from 'bun:test'

import {
  EFailover,
  EFinishReason,
  EProviderFailureKind,
  EProviderFailureScope,
  EProviderRetry,
  ModelPort,
  toAccountId,
  toEventId,
  type Assembled,
  type FailoverArgs,
  type FailoverResult,
  type ModelStepResult,
} from '@dltech/atlas-core'

import { instantRetry } from '../../__tests__/exit-fixture'
import type { NormalizeFailure } from '../../model/run-failure'
import { takeModelStepWithRetry } from '../retrying-step'

const ASSEMBLED: Assembled = { system: [], messages: [] }

const REPREPARED: Assembled = {
  system: [],
  messages: [
    {
      message: { role: 'user', content: [{ type: 'text', text: 'rebuilt' }] },
      origin: { eventId: toEventId('e-rebuilt'), seq: 2 },
    },
  ],
}

const QUOTA_MESSAGE = 'usage limit reached'

const reply = (): ModelStepResult => ({
  parts: [{ type: 'text', text: 'answer' }],
  toolCalls: [],
  finishReason: EFinishReason.Stop,
})

const quotaFailure: NormalizeFailure = ({ message }) => ({
  kind: EProviderFailureKind.Quota,
  scope: EProviderFailureScope.Credential,
  retry: EProviderRetry.Never,
  message,
})

type Outcome = 'quota' | 'ok'

class RotatingQuotaModel extends ModelPort {
  readonly identity = { id: 'anthropic', modelId: 'claude-opus-5-5' }
  calls = 0
  readonly asked: (readonly string[])[] = []

  constructor(
    private readonly outcomes: readonly Outcome[],
    private readonly accounts: readonly string[],
  ) {
    super()
  }

  step: ModelPort['step'] = () => {
    const outcome = this.outcomes[this.calls] ?? 'ok'
    this.calls += 1
    return outcome === 'quota' ? Promise.reject(new Error(QUOTA_MESSAGE)) : Promise.resolve(reply())
  }

  override async failover(args: FailoverArgs): Promise<FailoverResult> {
    this.asked.push(args.tried)
    const left = this.accounts[this.asked.length - 1]
    return this.asked.length < this.accounts.length && left !== undefined
      ? { type: EFailover.Switched, left: toAccountId(left) }
      : { type: EFailover.None }
  }
}

class StuckRotationModel extends ModelPort {
  readonly identity = { id: 'anthropic', modelId: 'claude-opus-5-5' }
  calls = 0

  step: ModelPort['step'] = () => {
    this.calls += 1
    return Promise.reject(new Error(QUOTA_MESSAGE))
  }

  override async failover(): Promise<FailoverResult> {
    return { type: EFailover.Switched, left: toAccountId('account-a') }
  }
}

class QuotaModel extends ModelPort {
  readonly identity = { id: 'anthropic', modelId: 'claude-opus-5-5' }
  calls = 0

  step: ModelPort['step'] = () => {
    this.calls += 1
    return Promise.reject(new Error(QUOTA_MESSAGE))
  }
}

const stepOf = (args: {
  model: ModelPort
  prepare?: (() => Promise<{ ok: true; assembled: Assembled }>) | undefined
  logs?: { willRetry: boolean }[]
}): ReturnType<typeof takeModelStepWithRetry> =>
  takeModelStepWithRetry({
    model: args.model,
    tools: [],
    onChunk: undefined,
    assembled: ASSEMBLED,
    signal: new AbortController().signal,
    retry: {
      ...instantRetry,
      log: (entry) => args.logs?.push({ willRetry: entry.willRetry }),
    },
    normalizeFailure: quotaFailure,
    ...(args.prepare === undefined ? {} : { prepare: args.prepare }),
  })

describe('a model step on a used-up account', () => {
  it('moves to the next account, resets the attempts and answers from it', async () => {
    const model = new RotatingQuotaModel(['quota', 'ok'], ['account-a', 'account-b'])
    const logs: { willRetry: boolean }[] = []
    let prepares = 0

    const result = await stepOf({
      model,
      logs,
      prepare: async () => {
        prepares += 1
        return { ok: true, assembled: REPREPARED }
      },
    })

    if (!result.ok) throw new Error('the step should have answered on the next account')
    expect(result.assembled).toEqual(REPREPARED)
    expect(model.calls).toBe(2)
    expect(model.asked).toEqual([[]])
    expect(prepares).toBe(1)
    expect(logs).toEqual([{ willRetry: true }])
  })

  it.each([
    { thrown: new Error('context gone'), message: 'context gone' },
    { thrown: { message: 'shaped like an error' }, message: '[object Object]' },
  ])('returns $message when the re-prepare throws', async ({ thrown, message }) => {
    const model = new RotatingQuotaModel(['quota', 'ok'], ['account-a', 'account-b'])

    const result = await stepOf({
      model,
      prepare: async () => {
        throw thrown
      },
    })

    expect(result).toEqual({ ok: false, message, cause: thrown })
    expect(model.calls).toBe(1)
  })

  it('makes one call per account, then returns the failure when every account is used up', async () => {
    const model = new RotatingQuotaModel(['quota', 'quota', 'ok'], ['account-a', 'account-b'])

    await expect(stepOf({ model })).rejects.toThrow(QUOTA_MESSAGE)
    expect(model.calls).toBe(2)
    expect(model.asked).toEqual([[], ['account-a']])
  })

  it('fails as before when the port knows no other account', async () => {
    const model = new RotatingQuotaModel(['quota', 'ok'], ['account-a'])

    await expect(stepOf({ model })).rejects.toThrow(QUOTA_MESSAGE)
    expect(model.calls).toBe(1)
    expect(model.asked).toEqual([[]])
  })

  it('leaves each account once per step, even when the port keeps naming the same one', async () => {
    const model = new StuckRotationModel()

    await expect(stepOf({ model })).rejects.toThrow(QUOTA_MESSAGE)
    expect(model.calls).toBe(2)
  })

  it('fails as before when the port cannot rotate at all', async () => {
    const model = new QuotaModel()

    await expect(stepOf({ model })).rejects.toThrow(QUOTA_MESSAGE)
    expect(model.calls).toBe(1)
  })
})
