import { describe, expect, test } from 'bun:test'

import {
  EFinishReason,
  ELane,
  ModelPort,
  type ModelStepResult,
  type ProviderIdentity,
  type RestoredChat,
} from '../index'
import { pauseOnFirstDelta, stopOnFirstDelta, userTextsOf, withChat } from './chat-fixture'

const partTypesOf = (chat: RestoredChat): string[] =>
  chat.messages.flatMap((message) => message.parts.map((part) => part.type))

class ReasoningModel extends ModelPort {
  readonly identity: ProviderIdentity = { id: 'scripted', modelId: 'reasoning' }

  async step(): Promise<ModelStepResult> {
    return {
      parts: [
        { type: 'reasoning', text: 'weigh the options' },
        { type: 'text', text: 'the answer' },
      ],
      toolCalls: [],
      finishReason: EFinishReason.Stop,
    }
  }
}

describe('choosing what a restored transcript shows', () => {
  test('reasoning is withheld unless the caller opts in', async () => {
    await withChat(async (chat) => {
      await chat.agentOn({ model: new ReasoningModel() }).send('think')

      expect(partTypesOf(await chat.restore())).toEqual(['text', 'text'])
      expect(partTypesOf(await chat.restore({ options: { includeReasoning: true } }))).toEqual([
        'text',
        'reasoning',
        'text',
      ])
    })
  })

  test('a message from another lane stays off the transcript unless the caller opts in', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: [{ text: 'a' }, { text: 'b' }] })
      await agent.send('Hello.')
      await agent.send({ text: 'Build finished.', lane: ELane.Notice, from: 'ci' })

      expect(userTextsOf(await chat.restore())).toEqual(['Hello.'])
      expect(userTextsOf(await chat.restore({ options: { includeOtherLanes: true } }))).toEqual([
        'Hello.',
        'Build finished.',
      ])
    })
  })

  test('an inline user image becomes a file part only when the caller opts in', async () => {
    await withChat(async (chat) => {
      await chat.agent({ steps: [{ text: 'a screen' }] }).send({
        text: 'What is this?',
        images: [{ path: 'screen.png', mediaType: 'image/png', data: 'AA==' }],
      })

      const plain = await chat.restore()
      const withFiles = await chat.restore({ options: { includeAttachments: true } })
      const files = (withFiles.messages[0]?.parts ?? []).filter((part) => part.type === 'file')

      expect(plain.messages[0]?.parts).toHaveLength(1)
      expect(files).toHaveLength(1)
      expect(files[0]).toMatchObject({
        mediaType: 'image/png',
        filename: 'screen.png',
        url: 'data:image/png;base64,AA==',
      })
    })
  })

  test('an interrupted reply is marked interrupted and a stop is marked stopped', async () => {
    const partial = { text: 'alpha beta gamma delta', streamMs: 600 }

    await withChat(async (chat) => {
      const agent = chat.agent({ steps: [{ ...partial }] })
      pauseOnFirstDelta(agent)
      await agent.send('go')

      expect((await chat.restore()).messages.at(-1)?.metadata).toMatchObject({ interrupted: true })
    })

    await withChat(async (chat) => {
      const agent = chat.agent({ steps: [{ ...partial }] })
      stopOnFirstDelta(agent)
      await agent.send('go')

      expect((await chat.restore()).messages.at(-1)?.metadata).toMatchObject({ stopped: true })
    })
  })
})
