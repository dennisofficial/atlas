import {
  EMPTY_PROMPT,
  advisorRequestOf,
  defaultPipeline,
  messagesFromEvents,
  systemPrompt,
  type Annotator,
  type Assembled,
  type AssemblyTrace,
  type ProviderIdentity,
  type RuleContext,
  type ThreadRequest,
  type ToolInvocation,
  type ToolOutcome,
} from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { FakeTool, InMemoryModelContext } from '../../testing'
import { rigOf, THREAD } from '../../__tests__/exit-fixture'
import { threadRequestOf } from '../thread-request'

const advisorIdentity: ProviderIdentity = { id: 'anthropic', modelId: 'claude-fable-5' }

const providerSpy = (seen: ProviderIdentity[]): Annotator => {
  const annotate = (input: Assembled, _trace: AssemblyTrace, ctx: RuleContext): Assembled => {
    seen.push(ctx.provider)
    return input
  }
  return Object.assign(annotate, { annotatorName: 'provider-spy' })
}

class AdvisorProbe extends FakeTool {
  asked: ThreadRequest | undefined

  constructor() {
    super('advisor', 'the advice')
  }

  override async invoke(args: ToolInvocation): Promise<ToolOutcome> {
    this.asked = await args.threadRequest?.({
      threadId: args.threadId,
      provider: advisorIdentity,
      beforeAnnotators: (assembled) =>
        advisorRequestOf({ assembled, question: 'is this right?', keepReasoning: false }),
    })
    return { ok: true, output: 'the advice', modelText: 'the advice' }
  }
}

const plainWithoutMarks = (value: unknown): string =>
  JSON.stringify(value, (key, inner) => (key === 'providerOptions' ? undefined : inner))

const markedMessageIndices = (assembled: Assembled): number[] =>
  assembled.messages.flatMap((item, index) =>
    item.message.content.some(
      (part) =>
        part.providerOptions !== undefined &&
        JSON.stringify(part.providerOptions).includes('cacheControl'),
    )
      ? [index]
      : [],
  )

describe('the thread request port', () => {
  it('reassembles the thread for the provider it is handed', async () => {
    const rig = rigOf({ script: [{ text: 'the answer' }] })
    await rig.runner.say({ threadId: THREAD, text: 'do the work' })

    const seen: ProviderIdentity[] = []
    const port = threadRequestOf({
      deps: {
        record: rig.record,
        modelContext: new InMemoryModelContext(rig.record),
        assembly: {
          rules: [
            systemPrompt({ prompt: () => EMPTY_PROMPT, launchDirectory: '/w' }),
            messagesFromEvents(),
          ],
          annotators: [providerSpy(seen)],
        },
        uploads: undefined,
        mediaUrls: undefined,
        trace: undefined,
      },
      tools: () => [],
    })

    const request = await port({ threadId: THREAD, provider: advisorIdentity })

    expect(seen).toEqual([advisorIdentity])
    expect(JSON.stringify(request.assembled)).toContain('do the work')
    expect(request.tools).toEqual([])
  }, 20_000)

  it('hands the advisor the request the main model saw, plus the question', async () => {
    const probe = new AdvisorProbe()
    const pipeline = defaultPipeline({ prompt: () => EMPTY_PROMPT, launchDirectory: '/w' })
    const rig = rigOf({
      assembly: pipeline,
      tools: [probe],
      script: [
        { calls: [{ callId: 'c1', name: 'advisor', input: { question: 'is this right?' } }] },
        { text: 'done' },
      ],
    })
    await rig.runner.say({ threadId: THREAD, text: 'do the work' })

    const mainRequest = rig.model.requests[0]
    if (mainRequest === undefined) throw new Error('the main model was never asked')
    const asked = probe.asked
    if (asked === undefined) throw new Error('the dispatch handed the tool no thread request')

    const request = asked.assembled
    expect(plainWithoutMarks(request.system)).toBe(plainWithoutMarks(mainRequest.assembled.system))
    expect(plainWithoutMarks(request.messages.slice(0, -1))).toBe(
      plainWithoutMarks(mainRequest.assembled.messages),
    )
    expect(JSON.stringify(request.messages.at(-1))).toContain('is this right?')
    expect(asked.tools).toEqual(mainRequest.tools)

    const question = request.messages.length - 1
    const marked = markedMessageIndices(request)
    expect(marked).toContain(question - 1)
    expect(marked).not.toContain(question)
    expect(marked.length).toBeLessThanOrEqual(4)
  }, 20_000)
})
