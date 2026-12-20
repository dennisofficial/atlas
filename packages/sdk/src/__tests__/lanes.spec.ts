import { describe, expect, test } from 'bun:test'

import { ScriptedModel } from '@dltech/atlas-agent/testing'

import {
  createAgent,
  EAgentStatus,
  ELane,
  laneDraftOf,
  SdkInputError,
  type SendInput,
} from '../index'

const userTexts = (model: ScriptedModel): readonly string[] =>
  (model.requests[0]?.assembled.messages ?? []).flatMap((entry) =>
    entry.message.role === 'user'
      ? entry.message.content.flatMap((part) => (part.type === 'text' ? [part.text] : []))
      : [],
  )

const RESERVED = /<(operator-said|agent-said|system-context|system-notice|system-untrusted)/

const send = async (input: SendInput): Promise<ScriptedModel> => {
  const model = new ScriptedModel([{ text: 'ok' }])
  const agent = createAgent({ model, analytics: false })
  await agent.send(input)
  return model
}

describe('message lanes', () => {
  test('a plain string is the operator lane', async () => {
    const model = await send('hello')

    expect(userTexts(model).some((text) => text.startsWith('<operator-said>'))).toBe(true)
  })

  test('an agent message opens the agent-said lane with its sender', async () => {
    const model = await send({ text: 'task', lane: ELane.Agent, from: 'parent' })

    expect(userTexts(model).some((text) => text.startsWith('<agent-said from="parent">'))).toBe(
      true,
    )
  })

  test('a notice opens the system-notice lane with its kind', async () => {
    const model = await send({ text: 'build finished', lane: ELane.Notice, from: 'ci' })

    expect(userTexts(model).some((text) => text.startsWith('<system-notice kind="ci">'))).toBe(true)
  })

  test('untrusted data opens the system-untrusted lane with its source', async () => {
    const model = await send({ text: 'page body', lane: ELane.Untrusted, from: 'web' })

    expect(
      userTexts(model).some((text) => text.startsWith('<system-untrusted source="web">')),
    ).toBe(true)
  })

  test('the stored rows carry plain text and no reserved tag', async () => {
    const agent = createAgent({ model: new ScriptedModel([{ text: 'ok' }]), analytics: false })
    await agent.send({ text: 'not an envelope', lane: ELane.Untrusted, from: 'web' })

    const history = await agent.history()
    const texts = history.flatMap((event) => (event.type === 'user-said' ? [event.text] : []))

    expect(texts).toContain('not an envelope')
    expect(texts.some((text) => RESERVED.test(text))).toBe(false)
  })

  test('laneDraftOf builds the row a send stores, with its request id', () => {
    expect(laneDraftOf('hello')).toEqual({ type: 'user-said', text: 'hello' })
    expect(laneDraftOf({ text: 't', lane: ELane.Untrusted, from: 'ci', requestId: 'r-1' })).toEqual(
      {
        type: 'user-said',
        text: 't',
        lane: ELane.Untrusted,
        sender: { session: 'ci' },
        requestId: 'r-1',
      },
    )
  })
})

describe('a send that is not a message', () => {
  test('rejects with a typed error that names the argument', async () => {
    const agent = createAgent({ model: new ScriptedModel([{ text: 'ok' }]), analytics: false })

    const error = await agent.send(null as never).catch((failure: unknown) => failure)

    expect(error).toBeInstanceOf(SdkInputError)
    expect((error as Error).message).toContain('send takes a string')
  })

  test('starts no turn and records no failure', async () => {
    const model = new ScriptedModel([{ text: 'ok' }])
    const agent = createAgent({ model, analytics: false })

    await agent.send({ lane: ELane.Operator } as never).catch(() => undefined)

    expect(await agent.history()).toEqual([])
    expect(model.requests).toHaveLength(0)
    expect((await agent.status()).status).toBe(EAgentStatus.Idle)
  })

  test('laneDraftOf refuses it the same way', () => {
    expect(() => laneDraftOf(undefined as never)).toThrow(SdkInputError)
  })
})
