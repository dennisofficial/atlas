import { describe, expect, it } from 'bun:test'
import {
  assemble,
  defaultPipeline,
  EAuthKind,
  EEffort,
  runningShellsReminder,
  stampDrafts,
  toAccountId,
  toCallId,
  toEventId,
  toRunId,
  toThreadId,
  type AssembledMessage,
  type EventDraft,
} from '@dltech/atlas-core'

import { AiSdkModelPort } from '../../ai-sdk-model-port'
import { toProviderPrompt } from '../../provider-prompt'
import { createProviderModel } from '..'
import { TEXT_STREAM } from './dynamic-tools-fixtures'
import { fakeFetch, FakeCredentials } from './provider-fixtures'

const astra = { id: 'openai', modelId: 'gpt-6.3-astra' }
const threadId = toThreadId('thread-1')
const shell = (totalCharacters: number) => ({
  shellId: 'shell-1',
  command: 'bun test',
  awaitingInput: false,
  totalCharacters,
})

const stepInput = (args: { step: number; printed?: number }) => {
  const drafts: EventDraft[] = [{ type: 'user-said', text: 'Check the build' }]
  for (let index = 0; index < args.step; index++) {
    const callId = toCallId(`call_${index}`)
    drafts.push(
      { type: 'tool-called', callId, name: 'read', input: {}, ordinal: 0 },
      { type: 'tool-result', callId, name: 'read', output: 'ok', modelText: 'ok' },
    )
  }
  const events = stampDrafts({
    drafts,
    envelopes: drafts.map((_, index) => ({
      id: toEventId(`evt-${index}`),
      seq: index + 1,
      threadId,
      runId: toRunId('run'),
      depth: 0,
      at: '2026-12-15T00:00:00.000Z',
    })),
  })
  return assemble({
    ...defaultPipeline({
      prompt: () => ({ blocks: [{ text: 'You are Atlas.' }], parts: [], skipped: [] }),
      launchDirectory: '/repo',
      runningShells: () => (args.printed === undefined ? [] : [shell(args.printed)]),
    }),
    ctx: { provider: astra, threadId, events, step: args.step },
  }).assembled
}

it('extends Codex input across tool steps while the shell changes and exits', async () => {
  const http = fakeFetch([{ body: TEXT_STREAM }])
  const model = createProviderModel({
    ref: { providerId: astra.id, modelId: astra.modelId },
    credentials: new FakeCredentials([
      {
        kind: EAuthKind.Oauth,
        accountId: toAccountId('acct-1'),
        accessToken: 'chatgpt-token',
        expiresAt: '2099-01-01T00:00:00Z',
        providerAccountId: 'chatgpt-acct',
      },
    ]),
    effort: () => EEffort.Medium,
    fetch: http.fetch,
  })
  const port = new AiSdkModelPort({ model })
  const signal = new AbortController().signal
  let previous: unknown[] = []
  for (const step of [{ step: 1, printed: 1 }, { step: 2, printed: 500 }, { step: 3 }]) {
    await port.step({ assembled: stepInput(step), tools: [], signal })
    const body = http.requests.at(-1)?.body as {
      input: unknown[]
      instructions?: string
      prompt_cache_key?: string
      prompt_cache_options?: unknown
    }
    expect(body.input.length).toBeGreaterThan(previous.length)
    expect(body.input.slice(0, previous.length)).toEqual(previous)
    expect(body.input.at(-1)).toMatchObject({ type: 'function_call_output' })
    expect(JSON.stringify(body.input)).not.toContain('running-shells')
    expect(body.instructions).toBe(
      step.printed === undefined ? undefined : runningShellsReminder([shell(step.printed)]),
    )
    expect(body.prompt_cache_key).toBe(threadId)
    expect(body.prompt_cache_options).toBeUndefined()
    previous = body.input
  }
})

const user = (text: string): AssembledMessage => ({
  message: { role: 'user', content: [{ type: 'text', text }] },
  origin: { eventId: toEventId('evt-1'), seq: 1 },
})
const reminder = (text: string): AssembledMessage => ({
  ...user(text),
  volatile: true,
  liveReminder: true,
})

describe('live reminders in the provider prompt', () => {
  it.each([
    { id: 'openai', modelId: 'gpt-6.1-sol' },
    { id: 'gateway', modelId: 'gpt-6.3-astra' },
  ])('preserves the input on $id/$modelId', (provider) => {
    const messages = [user('do the work'), reminder('shell')]
    const prompt = toProviderPrompt({ provider, assembled: { system: [], messages } })
    expect(prompt.messages).toEqual(messages.map((entry) => entry.message))
    expect(prompt.requestOptions).toBeUndefined()
  })

  it('preserves existing instructions and options before the ordered live rosters', () => {
    const requestOptions = { openai: { instructions: 'be brief', promptCacheKey: 'thread-1' } }
    const prompt = toProviderPrompt({
      provider: { id: 'openai', modelId: 'gpt-6.2-sol' },
      assembled: {
        system: [],
        requestOptions,
        messages: [user('work'), reminder('shells'), reminder('services'), reminder('agents')],
      },
    })
    expect(prompt.messages).toEqual([user('work').message])
    expect(prompt.requestOptions).toEqual({
      openai: {
        instructions: 'be brief\n\nshells\n\nservices\n\nagents',
        promptCacheKey: 'thread-1',
      },
    })
    expect(requestOptions.openai.instructions).toBe('be brief')
  })

  it('never lifts an advisor question, a non-tail reminder, mixed content or the entire input', () => {
    const mixed: AssembledMessage = {
      ...reminder('shell'),
      message: {
        role: 'user',
        content: [
          { type: 'text', text: 'shell' },
          { type: 'text', text: 'other' },
        ],
      },
    }
    for (const messages of [
      [user('work'), reminder('shell'), { ...user('question'), volatile: true as const }],
      [user('work'), mixed],
      [reminder('shell')],
    ]) {
      const prompt = toProviderPrompt({ provider: astra, assembled: { system: [], messages } })
      expect(prompt.messages).toEqual(messages.map((entry) => entry.message))
      expect(prompt.requestOptions).toBeUndefined()
    }
  })
})
