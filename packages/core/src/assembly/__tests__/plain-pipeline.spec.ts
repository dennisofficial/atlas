import { describe, expect, it } from 'bun:test'

import type { CompiledPrompt } from '../../prompt/compiled'
import { assemble } from '../assemble'
import { plainPipeline, plainRules } from '../pipeline'
import { contextFor, log, operatorSaidAs } from './log-fixture'

const PROJECT_DIRECTORY = '/w'

const compiled = (text: string): CompiledPrompt => ({
  blocks: [{ text }],
  parts: [],
  skipped: [],
})

describe('plainRules', () => {
  it('wraps the user text in the operator envelope', () => {
    const events = log([{ type: 'user-said', text: 'hello' }])

    const { assembled } = assemble({
      rules: plainRules({
        prompt: () => compiled('You help.'),
        launchDirectory: PROJECT_DIRECTORY,
      }),
      ctx: contextFor({ events }),
    })

    expect(assembled.system).toEqual([{ text: 'You help.', source: 'system-prompt' }])
    expect(assembled.messages.map((entry) => entry.message)).toEqual([
      { role: 'user', content: [{ type: 'text', text: operatorSaidAs('hello') }] },
    ])
  })

  it('adds no worktree, shells, services or agent blocks', () => {
    const events = log([
      { type: 'user-said', text: 'hello' },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'hi' }] },
    ])

    const { assembled, trace } = assemble({
      rules: plainRules({
        prompt: () => compiled('You help.'),
        launchDirectory: PROJECT_DIRECTORY,
      }),
      ctx: contextFor({ events }),
    })

    expect(trace.map((step) => step.name)).toEqual([
      'systemPrompt',
      'pinnedSystemContext',
      'messagesFromEvents',
      'rotatedHandoff',
      'noticeOrder',
      'compactedHistory',
      'opensOnUserTurn',
      'corruptImagesDropped',
      'imagesInContext',
    ])
    expect(assembled.messages).toHaveLength(2)
    expect(JSON.stringify(assembled.messages)).not.toContain('Project directory')
  })

  it('keeps a pinned context block, such as the deferred tool listing', () => {
    const events = log([
      { type: 'context-loaded', slot: 'deferred-tools', key: 'listing', content: 'search me' },
      { type: 'user-said', text: 'hello' },
    ])

    const { assembled } = assemble({
      rules: plainRules({
        prompt: () => compiled('You help.'),
        launchDirectory: PROJECT_DIRECTORY,
      }),
      ctx: contextFor({ events }),
    })

    expect(assembled.system.map((block) => block.text)).toEqual(['You help.', 'search me'])
  })
})

describe('plainPipeline', () => {
  it('is the plain rules with the default annotators', () => {
    const pipeline = plainPipeline({
      prompt: () => compiled('You help.'),
      launchDirectory: PROJECT_DIRECTORY,
    })

    expect(pipeline.rules.map((rule) => rule.ruleName)).toEqual([
      'systemPrompt',
      'pinnedSystemContext',
      'messagesFromEvents',
      'rotatedHandoff',
      'noticeOrder',
      'compactedHistory',
      'opensOnUserTurn',
      'corruptImagesDropped',
      'imagesInContext',
    ])
    expect(pipeline.annotators.map((annotator) => annotator.annotatorName)).toEqual([
      'cacheBreakpoints',
      'requestCacheKey:openai',
      'requestCacheKey:inference',
      'requestCacheKey:gateway',
    ])
  })
})
