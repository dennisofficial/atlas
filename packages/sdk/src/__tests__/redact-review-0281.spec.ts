import { describe, expect, test } from 'bun:test'

import { EAttachmentStore, EFinishReason, eventBodySchema } from '@dltech/atlas-core'

import { createAgent, inMemoryStore } from '../index'
import { redactSecrets } from '../redact'
import { redactedBody } from '../redact-drafts'
import { httpEventSink } from '../remote/sink'
import { scriptedModel } from '../testing'
import type { SendInput } from '../types'

type Capture = { store: string; history: string; live: string; sink: string }

const capture = async (args: {
  token: string
  threadId?: string
  input: SendInput
}): Promise<Capture> => {
  const store = inMemoryStore()
  const threadId = args.threadId ?? 'main'
  const redact = redactSecrets({ values: [args.token] })
  const agent = createAgent({
    model: scriptedModel(['ok']),
    store,
    threadId,
    redact,
    analytics: false,
  })
  const live: unknown[] = []
  const posted: string[] = []
  const sink = httpEventSink({
    url: 'https://receiver.invalid/events',
    streamId: 'test',
    redact,
    fetch: async (_url, init) => {
      posted.push(String(init?.body))
      return new Response(null, { status: 200 })
    },
  })
  const pump = (async () => {
    for await (const event of agent.events()) {
      live.push(event)
      sink.push(event)
      if (event.type === 'turn-end') break
    }
  })()
  await agent.send(args.input)
  await pump
  await sink.close()
  return {
    store: JSON.stringify(await store.load(threadId)),
    history: JSON.stringify(await agent.history()),
    live: JSON.stringify(live),
    sink: posted.join('\n'),
  }
}

const channels: readonly (keyof Capture)[] = ['store', 'history', 'live', 'sink']

describe('a redacted body never puts back a value the redactor changed', () => {
  for (const channel of channels) {
    test(`attachment data stays redacted in ${channel} when its store discriminator keeps its value`, async () => {
      const token = 'inline'
      const result = await capture({
        token,
        input: {
          text: 'go',
          attachments: [
            {
              id: 'a1',
              name: 'document.txt',
              mediaType: 'text/plain',
              size: 6,
              content: { store: EAttachmentStore.Inline, data: token },
            },
          ],
        },
      })
      expect(result[channel]).not.toContain(`"${token}$`)
      expect(result[channel]).not.toContain(`"data":"${token}"`)
    })
  }

  test('a media hash that its schema constrains never restores the secret', () => {
    const token = 'a'.repeat(64)
    const body = {
      type: 'user-said' as const,
      text: 'go',
      media: [
        { media: { hash: token, mediaType: 'image/png' as const, size: 1, width: 1, height: 1 } },
      ],
    }
    const result = redactedBody({ body, redact: redactSecrets({ values: [token] }) })
    expect(JSON.stringify(result)).not.toContain(token)
  })

  test('an upload id that its schema constrains never restores the secret', () => {
    const token = '12345678-1234-4234-8234-123456789012'
    const body = {
      type: 'user-said' as const,
      text: 'go',
      uploads: [{ uploadId: token, pathname: 'p', name: 'n', size: 1, mediaType: 'text/plain' }],
    }
    const result = redactedBody({ body, redact: redactSecrets({ values: [token] }) })
    expect(JSON.stringify(result)).not.toContain(token)
  })

  test('a placeholder longer than an upload name limit never restores its secret', () => {
    const token = 'abcdefgh'
    const body = {
      type: 'user-said' as const,
      text: 'go',
      uploads: [
        {
          uploadId: '12345678-1234-4234-8234-123456789012',
          pathname: 'p',
          name: token.repeat(25),
          size: 1,
          mediaType: 'text/plain',
        },
      ],
    }
    const result = redactedBody({ body, redact: redactSecrets({ values: [token] }) })
    expect(JSON.stringify(result)).not.toContain(token)
  })

  test('keeping one protocol value does not keep an otherwise valid later user value', () => {
    const token = 'stop'
    const body = {
      type: 'assistant-said' as const,
      parts: [{ type: 'text' as const, text: 'ok' }],
      finish: EFinishReason.Stop,
      usage: { inputTokens: 1, outputTokens: 1, modelId: `customer-${token}` },
    }
    const result = redactedBody({ body, redact: redactSecrets({ values: [token] }) })
    expect(JSON.stringify(result)).not.toContain(`customer-${token}`)
    expect((result as { finish?: unknown }).finish).toBe(EFinishReason.Stop)
  })
})

describe('a redacted user field fits its stored schema without keeping the secret', () => {
  const token = 'private-field-token'
  const bodies = [
    { type: 'worktree-entered' as const, path: token, branch: token },
    { type: 'pull-request-linked' as const, number: 1, url: token, repo: token, branch: token },
    {
      type: 'run-event' as const,
      repo: token,
      workflowRunId: 1,
      workflow: token,
      branch: token,
      url: token,
      status: 'completed',
      conclusion: 'success',
    },
    {
      type: 'assistant-said' as const,
      parts: [{ type: 'text' as const, text: 'ok' }],
      usage: { inputTokens: 1, outputTokens: 1, modelId: token, providerId: token },
    },
  ]
  for (const body of bodies) {
    test(body.type, () => {
      const result = redactedBody({
        body,
        redact: redactSecrets({ values: [token], placeholder: '' }),
      })
      expect(JSON.stringify(result)).not.toContain(token)
      expect(eventBodySchema.safeParse(result).success).toBe(true)
    })
  }
})
