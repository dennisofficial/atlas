import { describe, expect, test } from 'bun:test'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ScriptedModel } from '@dltech/atlas-agent/testing'

import { createAgent, defineSdkPlugin, PromptFragment } from '../index'

class EmptyFragment extends PromptFragment {
  readonly id = 'test.empty'
  text(): string {
    return ''
  }
}

class BlankFragment extends PromptFragment {
  readonly id = 'test.blank'
  text(): string {
    return ' \n\t '
  }
}

class RealFragment extends PromptFragment {
  readonly id = 'test.real'
  text(): string {
    return 'real guidance'
  }
}

class PaddedFragment extends PromptFragment {
  readonly id = 'test.padded'
  text(): string {
    return '  padded guidance\n'
  }
}

const systemTextsOf = async (prompts: readonly PromptFragment[]): Promise<readonly string[]> => {
  const cwd = await mkdtemp(join(tmpdir(), 'atlas-prompt-'))
  const model = new ScriptedModel([{ text: 'done' }])
  const agent = createAgent({
    cwd,
    model,
    plugins: [defineSdkPlugin({ name: 'test', prompts })],
  })

  await agent.send('go')

  return (model.requests[0]?.assembled.system ?? []).map((block) => block.text)
}

describe('system blocks built from prompt fragments', () => {
  test('leaves out a fragment that produces no text', async () => {
    const texts = await systemTextsOf([new RealFragment(), new EmptyFragment()])

    expect(texts).toContain('real guidance')
    expect(texts.filter((text) => text.trim() === '')).toEqual([])
  })

  test('leaves out a fragment that produces only whitespace', async () => {
    const texts = await systemTextsOf([new BlankFragment(), new RealFragment()])

    expect(texts.every((text) => text.trim() !== '')).toBe(true)
  })

  test('keeps the text of a fragment that has some', async () => {
    const texts = await systemTextsOf([new PaddedFragment()])

    expect(texts).toContain('  padded guidance\n')
  })
})
