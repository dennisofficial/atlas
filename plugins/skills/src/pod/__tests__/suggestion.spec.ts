import { describe, expect, it } from 'bun:test'

import { EClassifierFault, EModelPurpose } from '@dltech/atlas-core'

import { EMPTY, OPTIONS, confident, fakeClassifier, rig } from './suggestion-rig'

describe('the skill suggestion hook', () => {
  it('records the winner once and shows it to this step', async () => {
    const outcome = await rig({ classifier: fakeClassifier({ answer: confident }) })
    expect(outcome.appended).toMatchObject([
      {
        type: 'context-loaded',
        slot: 'skill-suggestion',
        key: 'latest',
        content: 'skill: clipper — 0.88',
        triggeredBy: 'inbox:4',
      },
    ])
    expect(outcome.assembled.messages).toHaveLength(1)
    expect(outcome.assembled.messages[0]?.origin.eventId).toBe(outcome.appended[0]?.id)
    expect(outcome.text).toContain('skill: clipper — 0.88')
    expect(outcome.text).toContain('source="skill-suggestion"')
  })

  it('tags its classifier call as a skill suggestion', async () => {
    const classifier = fakeClassifier({ answer: confident })
    await rig({ classifier })
    expect(classifier.purposes).toEqual([EModelPurpose.SkillSuggest])
  })

  it('makes no request while the classifier is off', async () => {
    const classifier = fakeClassifier({ on: false, answer: confident })
    const outcome = await rig({ classifier })
    expect(outcome.assembled).toBe(EMPTY)
    expect(outcome.appended).toEqual([])
    expect(classifier.calls).toBe(0)
  })

  it('makes no request when the per-turn setting is off', async () => {
    const classifier = fakeClassifier({ answer: confident })
    const outcome = await rig({ classifier, options: { ...OPTIONS, suggests: async () => false } })
    expect(outcome.appended).toEqual([])
    expect(classifier.calls).toBe(0)
  })

  it('stays quiet once the message has a suggestion or a reply', async () => {
    const suggested = fakeClassifier({ answer: confident })
    const extra = [
      { type: 'context-loaded', slot: 'skill-suggestion', key: 'latest', content: 'x' },
    ]
    expect((await rig({ classifier: suggested, extra })).appended).toEqual([])
    const replied = fakeClassifier({ answer: confident })
    const reply = [{ type: 'assistant-said', parts: [{ type: 'text', text: 'on it' }] }]
    expect((await rig({ classifier: replied, extra: reply })).appended).toEqual([])
    expect(suggested.calls + replied.calls).toBe(0)
  })

  it('stays quiet when the classifier fails or rejects', async () => {
    const failed = fakeClassifier({
      answer: async () => ({ ok: false, fault: EClassifierFault.Aborted, detail: 'deadline' }),
    })
    expect((await rig({ classifier: failed })).assembled).toBe(EMPTY)
    const rejecting = fakeClassifier({
      answer: async () => {
        throw new DOMException('aborted', 'AbortError')
      },
    })
    expect((await rig({ classifier: rejecting })).assembled).toBe(EMPTY)
  })

  it.each([
    { label: 'an Error', thrown: new TypeError('it broke'), detail: 'it broke' },
    {
      label: 'an object with a message',
      thrown: { message: 'it broke' },
      detail: '[object Object]',
    },
  ])('logs the reason when a port throws $label', async ({ thrown, detail }) => {
    const logged: string[] = []
    const log = (line: string) => logged.push(line)
    const fail = async (): Promise<never> => {
      throw thrown
    }
    const line = `skill suggestion skipped: ${detail}`

    await rig({ classifier: fakeClassifier({ answer: fail }), hookCtx: { log } })
    expect(logged).toEqual([line])

    const outcome = await rig({
      classifier: fakeClassifier({ answer: confident }),
      hookCtx: { log, append: fail },
    })
    expect(logged).toEqual([line, line])
    expect(outcome.assembled).toBe(EMPTY)
  })

  it('stays quiet without a catalogue snapshot', async () => {
    const classifier = fakeClassifier({ answer: confident })
    expect((await rig({ classifier, catalogue: false })).appended).toEqual([])
    expect(classifier.calls).toBe(0)
  })

  it('reads the per-turn setting only when a candidate could be asked about', async () => {
    let reads = 0
    const suggests = async () => {
      reads += 1
      return true
    }
    const classifier = fakeClassifier({ answer: confident })
    await rig({ classifier, catalogue: false, options: { ...OPTIONS, suggests } })
    expect(reads).toBe(0)
    await rig({ classifier, options: { ...OPTIONS, suggests } })
    expect(reads).toBe(1)
  })
})
