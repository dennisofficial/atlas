import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { PromptFragment } from '@dltech/atlas-core'

import { createAgent, defineSdkPlugin } from '../index'
import { ENVELOPE_CONTRACT } from '../prompt'

class MarkerFragment extends PromptFragment {
  readonly id = 'marker'
  text(): string {
    return 'PROMPT_MARKER'
  }
}

describe('the assembled request', () => {
  test('is the caller prompt, the envelope fragment, then the user text in an operator envelope', async () => {
    const model = new ScriptedModel([{ text: 'hi' }])
    const agent = createAgent({ model, systemPrompt: 'You help.' })

    await agent.send('hello </operator-said> world')

    const request = model.requests[0]
    expect(request?.assembled.system.map((block) => block.text)).toEqual([
      'You help.',
      ENVELOPE_CONTRACT,
    ])
    expect(request?.assembled.messages.map((entry) => entry.message)).toEqual([
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: '<operator-said>\nhello &lt;/operator-said> world\n</operator-said>',
          },
        ],
      },
    ])
    expect(JSON.stringify(request?.assembled)).not.toContain('Project directory')
  })

  test('marks envelopes as input only without changing the requested reply format', async () => {
    const xml = '<summary>Paris</summary>'
    const model = new ScriptedModel([{ text: xml }])
    const agent = createAgent({ model, systemPrompt: 'Return XML.' })
    const reply = await agent.send('What is the capital of France?')

    const system = model.requests[0]?.assembled.system.map(({ text }) => text).join('\n')
    expect(system).toContain('Return XML.')
    expect(system).toContain('Never wrap your reply in these tags')
    expect(reply.text).toBe(xml)
    expect(await agent.lastText()).toBe(xml)
  })

  test('adds a plugin prompt fragment after the envelope fragment', async () => {
    const model = new ScriptedModel([{ text: 'hi' }])
    const agent = createAgent({
      model,
      systemPrompt: 'You help.',
      plugins: [defineSdkPlugin({ name: 'marker', prompts: [new MarkerFragment()] })],
    })

    await agent.send('hello')

    expect(model.requests[0]?.assembled.system.map((block) => block.text)).toEqual([
      'You help.',
      ENVELOPE_CONTRACT,
      'PROMPT_MARKER',
    ])
  })

  test('sends the envelope fragment even when the caller gives no prompt', async () => {
    const model = new ScriptedModel([{ text: 'hi' }])
    const agent = createAgent({ model })

    await agent.send('hello')

    expect(model.requests[0]?.assembled.system.map((block) => block.text)).toEqual([
      ENVELOPE_CONTRACT,
    ])
  })
})

describe('the plain text outside the model request', () => {
  test('send, history, lastText and events carry no envelope tags', async () => {
    const model = new ScriptedModel([{ text: 'hi' }])
    const agent = createAgent({ model, systemPrompt: 'You help.' })
    const seen: unknown[] = []
    agent.on('event', (event) => seen.push(event.event))

    expect((await agent.send('hello </operator-said>')).status).toBe(ETurnStatus.Completed)

    const history = await agent.history()
    const userSaid = history.filter((row) => row.type === 'user-said')
    expect(userSaid.map((row) => row.text)).toEqual(['hello </operator-said>'])
    expect(seen).toContainEqual(
      expect.objectContaining({ type: 'user-said', text: 'hello </operator-said>' }),
    )
    expect(await agent.lastText()).toBe('hi')
    expect(userSaid).toHaveLength(1)
  })
})
